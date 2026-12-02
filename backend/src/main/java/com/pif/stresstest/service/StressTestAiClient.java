package com.pif.stresstest.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pif.ai.config.AiServiceProperties;
import com.pif.common.exception.AiServiceUnavailableException;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.time.Duration;
import java.util.Map;

/**
 * Client HTTP du service IA de stress testing (FastAPI, ai/stress/api.py).
 * Délai de lecture long : le premier appel peut entraîner les modèles (environ une minute).
 */
@Component
public class StressTestAiClient {

    private final RestTemplate restTemplate;
    private final AiServiceProperties properties;

    public StressTestAiClient(RestTemplateBuilder builder, AiServiceProperties properties) {
        this.properties = properties;
        this.restTemplate = builder
                .setConnectTimeout(Duration.ofSeconds(3))
                .setReadTimeout(Duration.ofSeconds(180))
                .build();
    }

    public JsonNode get(String path) {
        try {
            return restTemplate.getForObject(url(path), JsonNode.class);
        } catch (RestClientException e) {
            throw unavailable(e);
        }
    }

    public JsonNode post(String path, Map<String, Object> body) {
        try {
            return restTemplate.postForObject(url(path), body, JsonNode.class);
        } catch (HttpClientErrorException e) {
            throw new IllegalArgumentException("Requête de stress test refusée par le service IA : " + e.getResponseBodyAsString());
        } catch (RestClientException e) {
            throw unavailable(e);
        }
    }

    /**
     * Comme {@link #get(String)}, mais une réponse 4xx (ou 501) du service IA, par exemple des fichiers de
     * prévision absents ou un paramètre invalide, est renvoyée avec son message au lieu d'être prise pour une panne.
     */
    public JsonNode getStrict(String path) {
        try {
            return restTemplate.getForObject(url(path), JsonNode.class);
        } catch (HttpStatusCodeException e) {
            if (e.getStatusCode().is4xxClientError() || e.getStatusCode().value() == 501) {
                throw new IllegalArgumentException(detail(e.getResponseBodyAsString()));
            }
            throw unavailable(e);
        } catch (RestClientException e) {
            throw unavailable(e);
        }
    }

    private static String detail(String body) {
        try {
            JsonNode detail = new ObjectMapper().readTree(body).path("detail");
            if (detail.isTextual()) {
                return detail.asText();
            }
        } catch (Exception ignored) {
            // corps non JSON : on le renvoie tel quel
        }
        return "Requête refusée par le service IA : " + body;
    }

    private String url(String path) {
        return properties.getBaseUrl() + "/api/ai/stress" + path;
    }

    private AiServiceUnavailableException unavailable(RestClientException e) {
        return new AiServiceUnavailableException(
                "Service IA de stress testing indisponible (" + properties.getBaseUrl() + "). Lancez `py ai_server.py` dans ai/.", e);
    }
}
