package com.kira.smartlife.media;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class SigV4Test {

  /** AWS's published presigned-URL example (S3 API reference, "Authenticating Requests: Using Query Parameters"). */
  @Test
  void matchesAwsExample() {
    String url = SigV4.presign("GET", "https", "examplebucket.s3.amazonaws.com", "/test.txt", "us-east-1",
        "AKIAIOSFODNN7EXAMPLE", "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", Instant.parse("2013-05-24T00:00:00Z"),
        Duration.ofDays(1)).toString();
    assertThat(url).endsWith("X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404");
    assertThat(url).contains("X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request");
  }
}
