package com.pif.stresstest.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pif.common.exception.AiServiceUnavailableException;
import com.pif.stresstest.service.StressTestAiClient;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(classes = com.pif.PifApplication.class)
@AutoConfigureMockMvc
class MacroStressControllerIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockBean
    private StressTestAiClient aiClient;

    @Test
    @DisplayName("GET /api/v1/stress-test/macro/status - Sans JWT : 401")
    void shouldRejectUnauthenticated() throws Exception {
        mockMvc.perform(get("/api/v1/stress-test/macro/status"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @WithMockUser(roles = "TRADER")
    @DisplayName("GET /macro/scenarios - Pays par défaut TN, résultat du service IA relayé")
    void shouldRelayScenariosForDefaultCountry() throws Exception {
        when(aiClient.getStrict("/macro/scenarios?country=TN"))
                .thenReturn(objectMapper.readTree("{\"country\":\"TN\",\"summary\":[{\"scenario\":\"severe\"}]}"));
        mockMvc.perform(get("/api/v1/stress-test/macro/scenarios"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.country").value("TN"))
                .andExpect(jsonPath("$.summary[0].scenario").value("severe"));
    }

    @Test
    @WithMockUser(roles = "TRADER")
    @DisplayName("GET /macro/baseline - Code pays normalisé en majuscules")
    void shouldNormalizeCountry() throws Exception {
        when(aiClient.getStrict("/macro/baseline?country=MA"))
                .thenReturn(objectMapper.readTree("{\"country\":\"MA\"}"));
        mockMvc.perform(get("/api/v1/stress-test/macro/baseline").param("country", "ma"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.country").value("MA"));
    }

    @Test
    @WithMockUser(roles = "TRADER")
    @DisplayName("GET /macro/baseline - Code pays invalide : 400, le service IA n'est pas appelé")
    void shouldRejectInvalidCountry() throws Exception {
        mockMvc.perform(get("/api/v1/stress-test/macro/baseline").param("country", "../etc"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
        verify(aiClient, never()).getStrict(any());
    }

    @Test
    @WithMockUser(roles = "TRADER")
    @DisplayName("GET /macro/sensitivity - Niveau inconnu : 400")
    void shouldRejectInvalidLevel() throws Exception {
        mockMvc.perform(get("/api/v1/stress-test/macro/sensitivity").param("level", "extreme"))
                .andExpect(status().isBadRequest());
        verify(aiClient, never()).getStrict(any());
    }

    @Test
    @WithMockUser(roles = "TRADER")
    @DisplayName("GET /macro/sensitivity - Niveau par défaut : severe")
    void shouldDefaultToSevereLevel() throws Exception {
        when(aiClient.getStrict("/macro/sensitivity?country=TN&level=severe"))
                .thenReturn(objectMapper.readTree("{\"level\":\"severe\",\"rows\":[]}"));
        mockMvc.perform(get("/api/v1/stress-test/macro/sensitivity"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.level").value("severe"));
    }

    @Test
    @WithMockUser(roles = "TRADER")
    @DisplayName("GET /macro/scenarios - Prévisions absentes côté IA : 400 avec le message, pas 503")
    void shouldRelayMissingArtifactsAsBadRequest() throws Exception {
        when(aiClient.getStrict(any())).thenThrow(new IllegalArgumentException("forecast_baseline_TN.csv introuvable."));
        mockMvc.perform(get("/api/v1/stress-test/macro/scenarios"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }

    @Test
    @WithMockUser(roles = "TRADER")
    @DisplayName("GET /macro/status - Service IA arrêté : 503")
    void shouldReturn503WhenAiDown() throws Exception {
        when(aiClient.getStrict(any())).thenThrow(new AiServiceUnavailableException("IA indisponible", null));
        mockMvc.perform(get("/api/v1/stress-test/macro/status"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.status").value(503));
    }

    @Test
    @WithMockUser(roles = "TRADER")
    @DisplayName("POST /macro/run - Sans chocs : 400")
    void shouldRequireShocks() throws Exception {
        mockMvc.perform(post("/api/v1/stress-test/macro/run")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @WithMockUser(roles = "TRADER")
    @DisplayName("POST /macro/run - Scénario personnalisé relayé au service IA")
    void shouldRelayCustomRun() throws Exception {
        when(aiClient.post(eq("/macro/run"), anyMap()))
                .thenReturn(objectMapper.readTree("{\"country\":\"TN\",\"impact\":{\"d_roa_pire\":-0.2}}"));
        mockMvc.perform(post("/api/v1/stress-test/macro/run")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"country\":\"TN\",\"shocks\":{\"gdp_growth\":3.0}}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.impact.d_roa_pire").value(-0.2));
    }
}
