package com.db.kiragateway.dashboard;

import com.db.kiragateway.credit.CreditCardRepository;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockingDetails;

class DashboardServiceTest {

    @Test
    void adminDashboardDoesNotReadTheDroppedPredictionTables() {
        var jdbc = mock(NamedParameterJdbcTemplate.class);
        var service = new DashboardService(new DashboardRepository(jdbc), mock(CreditCardRepository.class));

        var response = service.build(1, "admin", "admin");

        assertThat(response.soccer()).isNotNull();
        assertThat(mockingDetails(jdbc).getInvocations())
                .isNotEmpty()
                .noneMatch(call -> call.getArgument(0).toString().contains("prediction"));
    }
}
