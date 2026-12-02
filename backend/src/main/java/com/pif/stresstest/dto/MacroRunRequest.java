package com.pif.stresstest.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Pattern;

import java.util.Map;

/**
 * Scénario macro personnalisé : taille du choc par variable (gdp_growth, inflation, unemployment, fx_change),
 * dans l'unité de la variable. Les bornes sont contrôlées par le service IA.
 */
public record MacroRunRequest(
        @Pattern(regexp = "^[A-Za-z]{2}$", message = "code pays à 2 lettres (ex. TN)") String country,
        @NotEmpty Map<String, Double> shocks
) {
}
