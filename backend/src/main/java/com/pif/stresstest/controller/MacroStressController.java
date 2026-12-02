package com.pif.stresstest.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.pif.auth.model.User;
import com.pif.stresstest.dto.MacroRunRequest;
import com.pif.stresstest.service.MacroStressService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/**
 * Stress testing macro-financier : prévisions 2027-2032, scénarios faible / moyen / sévère,
 * sensibilité par variable et explicabilité (SHAP / LIME). Utilisateurs authentifiés.
 */
@RestController
@RequestMapping("/api/v1/stress-test/macro")
public class MacroStressController {

    private final MacroStressService service;

    public MacroStressController(MacroStressService service) {
        this.service = service;
    }

    @GetMapping("/status")
    public ResponseEntity<JsonNode> status() {
        return ResponseEntity.ok(service.status());
    }

    @GetMapping("/baseline")
    public ResponseEntity<JsonNode> baseline(@RequestParam(defaultValue = "TN") String country) {
        return ResponseEntity.ok(service.baseline(country));
    }

    @GetMapping("/model")
    public ResponseEntity<JsonNode> model() {
        return ResponseEntity.ok(service.model());
    }

    @GetMapping("/scenarios")
    public ResponseEntity<JsonNode> scenarios(@RequestParam(defaultValue = "TN") String country) {
        return ResponseEntity.ok(service.scenarios(country));
    }

    @GetMapping("/sensitivity")
    public ResponseEntity<JsonNode> sensitivity(@RequestParam(defaultValue = "TN") String country,
                                                @RequestParam(defaultValue = "severe") String level) {
        return ResponseEntity.ok(service.sensitivity(country, level));
    }

    @GetMapping("/xai")
    public ResponseEntity<JsonNode> xai(@RequestParam(defaultValue = "TN") String country,
                                        @RequestParam(defaultValue = "severe") String level) {
        return ResponseEntity.ok(service.xai(country, level));
    }

    @PostMapping("/run")
    public ResponseEntity<JsonNode> run(@AuthenticationPrincipal User user, @Valid @RequestBody MacroRunRequest request) {
        return ResponseEntity.ok(service.run(user, request));
    }
}
