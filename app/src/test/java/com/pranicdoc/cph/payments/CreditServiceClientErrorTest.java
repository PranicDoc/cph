package com.pranicdoc.cph.payments;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class CreditServiceClientErrorTest {

    @Test
    void onlyTheSentenceOfAProblemDocumentReachesTheBuyer() {
        assertThat(CreditServiceClient.readableError("{\"status\":422,\"detail\":\"This coupon has expired\"}"))
                .isEqualTo("This coupon has expired");
        assertThat(CreditServiceClient.readableError("upstream down")).isEqualTo("upstream down");
        assertThat(CreditServiceClient.readableError("{\"status\":500}")).isEqualTo("{\"status\":500}");
    }
}
