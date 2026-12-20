package com.kira.smartlife.discovery.search;

import com.kira.smartlife.discovery.search.SearchDtos.SearchResponse;
import com.kira.smartlife.discovery.search.SearchDtos.Suggestion;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Public search and suggest (spec §9.1). Never logs the query text. */
@RestController
@RequestMapping("/api/v1/public")
public class SearchController {

  private final SearchService service;

  public SearchController(SearchService service) {
    this.service = service;
  }

  @GetMapping("/search")
  SearchResponse search(
      @RequestParam(defaultValue = "") @Size(max = 1000) String q,
      @RequestParam(required = false) @Pattern(regexp = "PRODUCT|ARTICLE|COLLECTION") String type,
      @RequestParam(required = false) @Pattern(regexp = "^[a-z0-9]+(-[a-z0-9]+)*$") @Size(max = 120) String category,
      @RequestParam(required = false) @DecimalMin("0") @DecimalMax("1000000000") BigDecimal minPrice,
      @RequestParam(required = false) Boolean minExclusive,
      @RequestParam(required = false) @DecimalMin("0") @DecimalMax("1000000000") BigDecimal maxPrice,
      @RequestParam(required = false) Boolean maxExclusive,
      @RequestParam(required = false) Boolean inStock,
      @RequestParam(defaultValue = "relevance") @Pattern(regexp = "relevance|price_asc|price_desc") String sort,
      @RequestParam(required = false) @Size(max = 400) String cursor,
      @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
    return service.search(new SearchService.Request(q, type, category, minPrice, minExclusive, maxPrice,
        maxExclusive, inStock, sort, cursor, size));
  }

  @GetMapping("/suggest")
  List<Suggestion> suggest(@RequestParam @Size(max = 100) String q,
                           @RequestParam(defaultValue = "8") @Min(1) @Max(8) int limit) {
    return service.suggest(q, limit);
  }
}
