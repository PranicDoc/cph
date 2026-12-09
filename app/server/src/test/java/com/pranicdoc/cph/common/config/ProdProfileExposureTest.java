package com.pranicdoc.cph.common.config;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;

import java.util.Properties;

import static org.assertj.core.api.Assertions.assertThat;

/** What the prod profile leaves out of the public surface. */
class ProdProfileExposureTest {

    private static Properties load(String file) {
        YamlPropertiesFactoryBean yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource(file));
        return yaml.getObject();
    }

    @Test
    void prodServesNoApiDocsOrSwaggerUi() {
        Properties prod = load("application-prod.yml");

        assertThat(prod.getProperty("springdoc.api-docs.enabled")).isEqualTo("false");
        assertThat(prod.getProperty("springdoc.swagger-ui.enabled")).isEqualTo("false");
    }

    @Test
    void healthDetailsAreForSuperAdminsOnly() {
        Properties base = load("application.yaml");

        assertThat(base.getProperty("management.endpoint.health.show-details")).isEqualTo("when-authorized");
        assertThat(base.getProperty("management.endpoint.health.roles")).isEqualTo("SUPADM");
    }

    @Test
    void localDevelopmentOriginsAreTrustedOnlyByTheLocalProfile() {
        assertThat(load("application.yaml").getProperty("app.cors.extra-origins")).isNullOrEmpty();
        assertThat(load("application-prod.yml").getProperty("app.cors.extra-origins")).isNullOrEmpty();
        assertThat(load("application-localdev.yml").getProperty("app.cors.extra-origins")).contains("localhost:3000");
    }
}
