package com.kira.speed.web;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.speed.race.Streets;
import com.kira.speed.store.Counts;
import com.kira.speed.store.Run;
import com.kira.speed.store.Runs;
import com.kira.speed.store.Tops;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.util.List;
import java.util.function.IntFunction;
import java.util.function.UnaryOperator;

/** Runs to race against, the table of the week and the numbers of the day. Described in {@code docs/protocol.md}. */
@RestController
@RequestMapping("/api")
class Api {
    /** A run of ten minutes and a bit. */
    private static final int MAX_BODY = 100_000;
    private static final String RIDER = "X-Rider";

    record Sent(String id) {
    }

    record Place(int rank) {
    }

    record Row(String name, List<Integer> look, int ms, String run, int points, boolean own) {
    }

    record Table(String week, List<Row> rows) {
    }

    private final Runs runs;
    private final Tops tops;
    private final Counts counts;
    private final ObjectMapper json;

    Api(Runs runs, Tops tops, Counts counts, ObjectMapper json) {
        this.runs = runs;
        this.tops = tops;
        this.counts = counts;
        this.json = json;
    }

    @PostMapping(path = "/runs", consumes = MediaType.APPLICATION_JSON_VALUE)
    Sent send(HttpServletRequest request) throws IOException {
        return new Sent(runs.save(read(request, Run::clean)));
    }

    @GetMapping("/runs/{id}")
    Run open(@PathVariable String id) throws IOException {
        Run run = runs.open(id);
        if (run == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return run;
    }

    /** Answers with the place of the rider, 0 when this run is not among the best. */
    @PostMapping(path = "/top", consumes = MediaType.APPLICATION_JSON_VALUE)
    Place enter(@RequestHeader(RIDER) String rider, HttpServletRequest request) throws IOException {
        return new Place(tops.enter(rider, read(request, Run::clean)));
    }

    /** The same by drift points. */
    @PostMapping(path = "/top/drift", consumes = MediaType.APPLICATION_JSON_VALUE)
    Place drift(@RequestHeader(RIDER) String rider, HttpServletRequest request) throws IOException {
        return new Place(tops.drift(rider, read(request, Run::clean)));
    }

    /** And by the points of the rush hour. */
    @PostMapping(path = "/top/rush", consumes = MediaType.APPLICATION_JSON_VALUE)
    Place rush(@RequestHeader(RIDER) String rider, HttpServletRequest request) throws IOException {
        return new Place(tops.rush(rider, read(request, Run::rushed)));
    }

    @GetMapping("/top/drift/{map}")
    Table drifts(@PathVariable int map, @RequestHeader(name = RIDER, required = false) String rider) {
        return table(map, rider, tops::drifts);
    }

    @GetMapping("/top/rush/{map}")
    Table rushes(@PathVariable int map, @RequestHeader(name = RIDER, required = false) String rider) {
        return table(map, rider, tops::rushes);
    }

    @GetMapping("/top/{map}")
    Table top(@PathVariable int map, @RequestHeader(name = RIDER, required = false) String rider) {
        return table(map, rider, tops::of);
    }

    private Table table(int map, String rider, IntFunction<Tops.Table> of) {
        if (!Streets.has(map)) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        Tops.Table table = of.apply(map);
        return new Table(table.week(), table.rows().stream().map(r -> new Row(r.name(), r.look(), r.ms(), r.run(), r.points(), r.rider().equals(rider))).toList());
    }

    @PostMapping("/count/{thing}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void count(@PathVariable String thing) throws IOException {
        counts.add(thing);
    }

    private Run read(HttpServletRequest request, UnaryOperator<Run> check) throws IOException {
        byte[] body = request.getInputStream().readNBytes(MAX_BODY + 1);
        if (body.length > MAX_BODY) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        Run run;
        try {
            run = json.readValue(body, Run.class);
        } catch (JsonProcessingException e) {
            run = null;
        }
        Run clean = run == null ? null : check.apply(run);
        if (clean == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return clean;
    }
}
