package com.kira.memory.media;

import org.junit.jupiter.api.Test;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.time.Duration;
import javax.imageio.ImageIO;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SimilarPhotosTest {
    private static long fp(byte[] bytes) {
        return SimilarPhotos.fingerprint(new ByteArrayInputStream(bytes));
    }

    @Test
    void reEncodedOrBrightenedCopyStaysClose() {
        long a = fp(TestImages.scene(1, 480, 360, 0, 0.9f));
        assertTrue(Long.bitCount(a ^ fp(TestImages.scene(1, 400, 300, 0, 0.5f))) <= 5);
        assertTrue(Long.bitCount(a ^ fp(TestImages.scene(1, 480, 360, 12, 0.9f))) <= 5);
    }

    @Test
    void differentSceneIsFar() {
        assertTrue(Long.bitCount(fp(TestImages.scene(1, 480, 360, 0, 0.9f)) ^ fp(TestImages.scene(2, 480, 360, 0, 0.9f))) > 12);
    }

    @Test
    void flatImageHasNothingToCompare() {
        assertEquals(0, fp(TestImages.solid(480, 360, 0x202020)));
    }

    @Test
    void oversizedImageIsSkipped() {
        assertEquals(0, fp(TestImages.solid(5000, 8, 0x808080)));
    }

    @Test
    void notAnImageGivesZero() {
        assertEquals(0, fp("not a jpeg".getBytes()));
    }

    @Test
    void smoothGradientHasNothingToCompare() throws IOException {
        BufferedImage img = new BufferedImage(480, 360, BufferedImage.TYPE_INT_RGB);
        for (int x = 0; x < 480; x++) for (int y = 0; y < 360; y++) img.setRGB(x, y, (255 - x * 255 / 479) * 0x010101);
        var out = new ByteArrayOutputStream();
        ImageIO.write(img, "jpg", out);
        assertEquals(0, fp(out.toByteArray()));
    }

    @Test
    void brokenImageSupportIsNotTakenAsNothingToCompare() {
        InputStream broken = new InputStream() {
            @Override
            public int read() {
                throw new NoClassDefFoundError("sun/awt/Image");
            }
        };
        assertThrows(IllegalStateException.class, () -> SimilarPhotos.fingerprint(broken));
    }

    @Test
    void readingAThumbnailPassesStreamErrorsOn() {
        InputStream failing = new InputStream() {
            @Override
            public int read() throws IOException {
                throw new IOException("connection reset");
            }
        };
        assertThrows(IOException.class, () -> SimilarPhotos.readThumb(failing, Duration.ofSeconds(1)));
    }

    @Test
    void readingAThumbnailGivesUpOnAStalledStream() {
        InputStream stalled = new InputStream() {
            @Override
            public int read() {
                try {
                    Thread.sleep(10_000);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                return -1;
            }
        };
        assertTimeoutPreemptively(Duration.ofSeconds(3),
            () -> assertThrows(IOException.class, () -> SimilarPhotos.readThumb(stalled, Duration.ofMillis(300))));
    }
}
