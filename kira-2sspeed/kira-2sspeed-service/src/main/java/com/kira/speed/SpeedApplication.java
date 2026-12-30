package com.kira.speed;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.speed.store.Counts;
import com.kira.speed.store.Runs;
import com.kira.speed.store.Tops;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.io.IOException;
import java.nio.file.Path;
import java.util.function.LongSupplier;

@SpringBootApplication
public class SpeedApplication {
    public static void main(String[] args) {
        SpringApplication.run(SpeedApplication.class, args);
    }

    /** Epoch milliseconds that never jump, even when the host corrects its clock in the middle of a race. */
    @Bean
    LongSupplier clock() {
        long wall = System.currentTimeMillis();
        long start = System.nanoTime();
        return () -> wall + (System.nanoTime() - start) / 1_000_000;
    }

    /** At most 4000 runs: 100 MB as they usually are, 300 MB if all of them lasted ten minutes. */
    @Bean
    Runs runs(@Value("${app.data-dir}") Path dir, ObjectMapper json, LongSupplier clock) throws IOException {
        return new Runs(dir, json, clock, 4_000);
    }

    @Bean
    Tops tops(@Value("${app.data-dir}") Path dir, ObjectMapper json, LongSupplier clock, Runs runs) throws IOException {
        return new Tops(dir, json, clock, runs);
    }

    @Bean
    Counts counts(@Value("${app.data-dir}") Path dir, LongSupplier clock) throws IOException {
        return new Counts(dir, clock);
    }
}
