package com.kira.speed;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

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
}
