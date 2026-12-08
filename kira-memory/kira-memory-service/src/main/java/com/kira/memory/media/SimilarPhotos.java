package com.kira.memory.media;

import com.kira.memory.storage.Blob;
import com.kira.memory.storage.BlobStore;
import com.kira.memory.storage.BlobStores;
import com.kira.memory.storage.StorageException;
import com.kira.memory.storage.StorageNotFoundException;
import com.kira.memory.storage.StorageProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InterruptedIOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.locks.ReentrantLock;

/** Finds look-alike photos: a 64-bit difference hash of each thumbnail, compared by Hamming distance. */
@Service
public class SimilarPhotos {
    /** Bits two near-identical photos (re-saved copy, double upload) may differ by, whatever their dates. */
    static final int SAME_ANY_DATE = 5;
    /** Bits two shots of one burst may differ by when taken within two minutes of each other. */
    static final int SAME_BURST = 10;
    /** Thumbnails are at most 480 px; anything far bigger is not one, and decoding it could exhaust memory. */
    static final int MAX_SIDE = 4096;
    /** Gray range under which a picture is flat (pocket shot, blank sky): its hash is noise and matches other flats. */
    static final int FLAT = 10;

    private static final Logger log = LoggerFactory.getLogger(SimilarPhotos.class);
    /** Storage errors in a row that end a backfill round (rate limit or outage); the next round carries on. */
    private static final int MAX_FAILURES = 3;
    /** Gap between thumbnail reads: the backfill shares Hugging Face's rate limit with the live gallery. */
    private static final Duration PACE = Duration.ofMillis(200);
    private static final Duration READ_DEADLINE = Duration.ofSeconds(30);

    private final JdbcClient jdbc;
    private final TransactionTemplate tx;
    private final BlobStores stores;
    /** Where the backfill left off, so photos that keep failing never block the ones after them. */
    private long backfillFrom;
    /** Two uploads are stored at once; one lock keeps a burst from getting two labels (single instance service). */
    private final ReentrantLock lock = new ReentrantLock();

    public SimilarPhotos(JdbcClient jdbc, TransactionTemplate tx, BlobStores stores) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.stores = stores;
    }

    private record Shape(Integer width, Integer height, LocalDateTime takenAt) {
    }

    private record Match(long id, Long similarGroup) {
    }

    private record Pending(long id, String provider, String thumbKey) {
    }

    /** Fingerprints photos stored before this feature (or whose fingerprint failed) from their stored thumbnails. */
    @Scheduled(initialDelay = 60_000, fixedDelay = 600_000)
    void backfill() {
        int n = backfillRound();
        if (n > 0) log.info("Fingerprinted {} photos", n);
    }

    /** One pass upward from where the last one stopped; returns how many photos got a fingerprint. */
    public synchronized int backfillRound() {
        int done = 0, failures = 0;
        while (true) {
            List<Pending> batch = jdbc.sql("SELECT id, provider, thumb_key FROM media WHERE kind = 'IMAGE' AND width IS NOT NULL "
                    + "AND height IS NOT NULL AND dhash IS NULL AND id > ? ORDER BY id LIMIT 100")
                .param(backfillFrom).query(Pending.class).list();
            if (batch.isEmpty()) {
                backfillFrom = 0;
                return done;
            }
            for (Pending p : batch) {
                BlobStore store = stores.get(StorageProvider.valueOf(p.provider()));
                if (store.configured()) {
                    try (Blob blob = store.open(p.thumbKey(), null)) {
                        byte[] thumb = readThumb(blob.body(), READ_DEADLINE);
                        assign(p.id(), fingerprint(new ByteArrayInputStream(thumb)));
                        done++;
                        failures = 0;
                    } catch (StorageNotFoundException e) {
                        assign(p.id(), 0);
                        done++;
                    } catch (StorageException | IOException e) {
                        log.warn("Reading the thumbnail of {} failed: {}", p.id(), e.getClass().getSimpleName());
                        if (++failures >= MAX_FAILURES) return done;
                    }
                }
                backfillFrom = p.id();
                try {
                    Thread.sleep(PACE);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    return done;
                }
            }
        }
    }

    /** Fingerprints a stored photo's local thumbnail and groups it. */
    void fingerprintAndAssign(long id, Path thumb) {
        try (InputStream in = Files.newInputStream(thumb)) {
            assign(id, fingerprint(in));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /**
     * Stores a photo's fingerprint and puts it with its closest look-alike: into that photo's group, or a new group
     * labelled with this photo's id (a photo is fingerprinted once, so labels never repeat). Groups never merge.
     */
    public void assign(long id, long dhash) {
        lock.lock();
        try {
            tx.executeWithoutResult(status -> write(id, dhash));
        } finally {
            lock.unlock();
        }
    }

    /**
     * Takes a photo out of its group ("Không giống"). It keeps its fingerprint, so it is never regrouped by the job,
     * and since groups never merge and labels never repeat it cannot land back in the old group. False when no row.
     */
    public boolean split(long id) {
        lock.lock();
        try {
            return jdbc.sql("UPDATE media SET similar_group = NULL WHERE id = ?").param(id).update() > 0;
        } finally {
            lock.unlock();
        }
    }

    private void write(long id, long dhash) {
        // A photo is fingerprinted once: an upload and a backfill round racing for it, the first one wins.
        Shape me = jdbc.sql("SELECT width, height, taken_at FROM media WHERE id = ? AND dhash IS NULL").param(id)
            .query(Shape.class).optional().orElse(null);
        if (me == null) return;
        Match match = dhash == 0 || me.width() == null || me.height() == null ? null : closest(id, dhash, me);
        if (match == null) {
            jdbc.sql("UPDATE media SET dhash = ? WHERE id = ?").params(dhash, id).update();
        } else if (match.similarGroup() != null) {
            jdbc.sql("UPDATE media SET dhash = ?, similar_group = ? WHERE id = ?").params(dhash, match.similarGroup(), id).update();
        } else {
            jdbc.sql("UPDATE media SET dhash = ?, similar_group = ? WHERE id = ?").params(dhash, id, id).update();
            jdbc.sql("UPDATE media SET similar_group = ? WHERE id = ?").params(id, match.id()).update();
        }
    }

    /**
     * The most similar other photo: same aspect ratio (±2 %), and few differing bits at any date or a few more within
     * two minutes. MySQL runs BIGINT bit operations as unsigned 64-bit, so negative hashes compare correctly.
     * shortcut: scans every fingerprint per photo, fine to ~100k photos; switch to multi-index hashing beyond.
     */
    private Match closest(long id, long dhash, Shape me) {
        return jdbc.sql("""
                SELECT id, similar_group FROM media
                WHERE id <> :id AND deleted_at IS NULL AND dhash IS NOT NULL AND dhash <> 0 AND width IS NOT NULL AND height IS NOT NULL
                  AND ABS(width * :h - :w * height) <= 0.02 * :w * height
                  AND (BIT_COUNT(dhash ^ :hash) <= :anyDate
                       OR (BIT_COUNT(dhash ^ :hash) <= :burst
                           AND taken_at BETWEEN :t - INTERVAL 2 MINUTE AND :t + INTERVAL 2 MINUTE))
                ORDER BY BIT_COUNT(dhash ^ :hash), ABS(TIMESTAMPDIFF(MICROSECOND, taken_at, :t)), id
                LIMIT 1""")
            .param("id", id).param("w", me.width()).param("h", me.height()).param("t", me.takenAt()).param("hash", dhash)
            .param("anyDate", SAME_ANY_DATE).param("burst", SAME_BURST)
            .query(Match.class).optional().orElse(null);
    }

    /**
     * The dHash of a JPEG: a 9×8 grid of average grays, one bit per cell brighter than its right neighbour.
     * 0 means nothing to compare (flat, too big or unreadable); never throws.
     */
    /**
     * Reads a stored thumbnail into memory within a deadline: a reset or stalled download is a storage error to
     * retry, never mistaken for an unreadable picture. The caller closes the stream, which unblocks a stalled read.
     */
    static byte[] readThumb(InputStream in, Duration deadline) throws IOException {
        var read = CompletableFuture.supplyAsync(() -> {
            try {
                return in.readNBytes((int) MediaService.MAX_THUMB_BYTES + 1);
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }, task -> Thread.ofVirtual().start(task));
        try {
            return read.get(deadline.toMillis(), TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            throw new IOException("Thumbnail read timed out");
        } catch (ExecutionException e) {
            throw e.getCause() instanceof UncheckedIOException u ? u.getCause() : new IOException(e.getCause());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new InterruptedIOException();
        }
    }

    public static long fingerprint(InputStream jpeg) {
        BufferedImage img;
        try (var in = ImageIO.createImageInputStream(jpeg)) {
            var readers = in == null ? null : ImageIO.getImageReaders(in);
            if (readers == null || !readers.hasNext()) return 0;
            ImageReader reader = readers.next();
            try {
                reader.setInput(in, true, true);
                if (reader.getWidth(0) > MAX_SIDE || reader.getHeight(0) > MAX_SIDE) return 0;
                img = reader.read(0);
            } finally {
                reader.dispose();
            }
        } catch (IOException | RuntimeException e) {
            return 0;
        } catch (LinkageError e) {
            // Image support missing from the runtime: not this picture's fault, so leave it for a retry.
            throw new IllegalStateException("Image decoding is unavailable", e);
        }
        return dhash(img);
    }

    private static long dhash(BufferedImage img) {
        int w = img.getWidth(), h = img.getHeight();
        if (w < 9 || h < 8) return 0;
        long[][] sum = new long[8][9];
        long[][] count = new long[8][9];
        for (int y = 0; y < h; y++) {
            int cy = y * 8 / h;
            for (int x = 0; x < w; x++) {
                int p = img.getRGB(x, y);
                int cx = x * 9 / w;
                sum[cy][cx] += ((p >> 16 & 255) * 299 + (p >> 8 & 255) * 587 + (p & 255) * 114) / 1000;
                count[cy][cx]++;
            }
        }
        long[][] cell = new long[8][9];
        long min = Long.MAX_VALUE, max = Long.MIN_VALUE;
        for (int cy = 0; cy < 8; cy++) {
            for (int cx = 0; cx < 9; cx++) {
                cell[cy][cx] = sum[cy][cx] / count[cy][cx];
                min = Math.min(min, cell[cy][cx]);
                max = Math.max(max, cell[cy][cx]);
            }
        }
        if (max - min < FLAT) return 0;
        long hash = 0;
        for (int cy = 0; cy < 8; cy++) {
            for (int cx = 0; cx < 8; cx++) {
                if (cell[cy][cx] > cell[cy][cx + 1]) hash |= 1L << (cy * 8 + cx);
            }
        }
        // A smooth gradient (window light, blurred background) hashes to almost all 0s or 1s and matches other gradients.
        int bits = Long.bitCount(hash);
        return bits <= 6 || bits >= 58 ? 0 : hash;
    }
}
