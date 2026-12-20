package com.kira.smartlife.jobs;

/** A failure retrying cannot fix (bad config, rejected auth, invalid data): the delivery goes DEAD at once. */
public class PermanentException extends Exception {

  public PermanentException(String message) {
    super(message);
  }
}
