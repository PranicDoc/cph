package com.pranicdoc.cph.common.security;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;

import java.util.Properties;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Prod's sign-in cookies stay first-party: the UI calls the API on its own origin, so other sites'
 * forms and scripts never need them. Lax still sends them on top-level navigations (the return from
 * Google sign-in, links in mails), and the CORS check refuses cross-site writes on top of this.
 */
class ProdCookieSettingsTest {

    @Test
    void prodCookiesAreSecureAndSameSiteLax() {
        YamlPropertiesFactoryBean yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application-prod.yml"));
        Properties prod = yaml.getObject();

        assertThat(prod).isNotNull();
        assertThat(prod.getProperty("app.cookies.same-site")).isEqualTo("Lax");
        assertThat(prod.getProperty("app.cookies.secure")).isEqualTo("true");
    }
}
