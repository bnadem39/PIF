package com.pif.stresstest.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.pif.audit.model.AuditAction;
import com.pif.audit.service.AuditService;
import com.pif.auth.model.User;
import com.pif.stresstest.dto.MacroRunRequest;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Stress testing macro-financier (prévisions 2027-2032, scénarios faible / moyen / sévère, SHAP / LIME) :
 * les calculs sont faits par le service IA (ai/stress/macro/api.py), ce service valide les paramètres et relaie.
 */
@Service
public class MacroStressService {

    private static final String DEFAULT_COUNTRY = "TN";
    private static final Set<String> LEVELS = Set.of("faible", "moyen", "severe");

    private final StressTestAiClient aiClient;
    private final AuditService auditService;

    public MacroStressService(StressTestAiClient aiClient, AuditService auditService) {
        this.aiClient = aiClient;
        this.auditService = auditService;
    }

    public JsonNode status() {
        return aiClient.getStrict("/macro/status");
    }

    public JsonNode baseline(String country) {
        return aiClient.getStrict("/macro/baseline?country=" + country(country));
    }

    public JsonNode model() {
        return aiClient.getStrict("/macro/model");
    }

    public JsonNode scenarios(String country) {
        return aiClient.getStrict("/macro/scenarios?country=" + country(country));
    }

    public JsonNode sensitivity(String country, String level) {
        return aiClient.getStrict("/macro/sensitivity?country=" + country(country) + "&level=" + level(level));
    }

    public JsonNode xai(String country, String level) {
        return aiClient.getStrict("/macro/xai?country=" + country(country) + "&level=" + level(level));
    }

    public JsonNode run(User user, MacroRunRequest request) {
        String country = country(request.country());
        Map<String, Object> body = new HashMap<>();
        body.put("country", country);
        body.put("shocks", request.shocks());
        JsonNode result = aiClient.post("/macro/run", body);
        auditService.record(user, AuditAction.STRESS_TEST_RUN, true,
                "Stress macro personnalisé : " + country + " " + request.shocks().keySet());
        return result;
    }

    /** Code pays ISO à 2 lettres (valeur injectée dans l'URL du service IA : on n'accepte que des lettres). */
    static String country(String value) {
        String code = (value == null || value.isBlank()) ? DEFAULT_COUNTRY : value.trim().toUpperCase(Locale.ROOT);
        if (!code.matches("[A-Z]{2}")) {
            throw new IllegalArgumentException("Code pays invalide : « " + value + " » (2 lettres, ex. TN).");
        }
        return code;
    }

    static String level(String value) {
        String level = (value == null || value.isBlank()) ? "severe" : value.trim().toLowerCase(Locale.ROOT);
        if (!LEVELS.contains(level)) {
            throw new IllegalArgumentException("Niveau invalide : « " + value + " » (faible, moyen ou severe).");
        }
        return level;
    }
}
