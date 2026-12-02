package com.kira.memory.media;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Random;

/** Repeatable JPEG test pictures: the same seed draws the same scene at any size, brightness and quality. */
public final class TestImages {
    private TestImages() {
    }

    public static byte[] scene(int seed, int width, int height, int brighten, float quality) {
        BufferedImage img = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(new Color(128, 128, 128));
        g.fillRect(0, 0, width, height);
        Random r = new Random(seed);
        for (int i = 0; i < 12; i++) {
            g.setColor(new Color(r.nextInt(256), r.nextInt(256), r.nextInt(256)));
            g.fillOval((int) (r.nextDouble() * width * 0.8), (int) (r.nextDouble() * height * 0.8),
                (int) (width * (0.15 + r.nextDouble() * 0.35)), (int) (height * (0.15 + r.nextDouble() * 0.35)));
        }
        g.dispose();
        if (brighten != 0) {
            for (int y = 0; y < height; y++) {
                for (int x = 0; x < width; x++) {
                    int p = img.getRGB(x, y);
                    img.setRGB(x, y, clamp((p >> 16 & 255) + brighten) << 16 | clamp((p >> 8 & 255) + brighten) << 8
                        | clamp((p & 255) + brighten));
                }
            }
        }
        return jpeg(img, quality);
    }

    public static byte[] solid(int width, int height, int rgb) {
        BufferedImage img = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(new Color(rgb));
        g.fillRect(0, 0, width, height);
        g.dispose();
        return jpeg(img, 0.9f);
    }

    private static int clamp(int v) {
        return Math.max(0, Math.min(255, v));
    }

    private static byte[] jpeg(BufferedImage img, float quality) {
        ImageWriter w = ImageIO.getImageWritersByFormatName("jpeg").next();
        var out = new ByteArrayOutputStream();
        try (var ios = new MemoryCacheImageOutputStream(out)) {
            ImageWriteParam p = w.getDefaultWriteParam();
            p.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            p.setCompressionQuality(quality);
            w.setOutput(ios);
            w.write(null, new IIOImage(img, null, null), p);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        } finally {
            w.dispose();
        }
        return out.toByteArray();
    }
}
