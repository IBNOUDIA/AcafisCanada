// Calculs du module Paiements (inscriptions payantes du Réveillon, etc.) :
// montants en cents, statuts, places et numéros de reçu.
import { describe, expect, it } from "vitest";
import {
  balanceDue,
  computeAmountDue,
  isValidAmount,
  normalizeEventCode,
  peopleLabel,
  receiptNumberFor,
  seatsFor,
  statusForPayment,
} from "../src/lib/eventPayments";

const prices = { priceMemberAdult: 30, priceGuestAdult: 40, priceChild: 15 };

describe("computeAmountDue", () => {
  it("applique le tarif membre ou invité aux adultes, et le tarif enfant", () => {
    expect(computeAmountDue(prices, true, 2, 2)).toBe(90);
    expect(computeAmountDue(prices, false, 2, 2)).toBe(110);
  });

  it("ne produit pas d'erreur d'arrondi avec des prix à virgule", () => {
    const odd = { priceMemberAdult: 0.1, priceGuestAdult: 0.2, priceChild: 0.7 };
    // En nombres à virgule, 0.1 * 3 + 0.7 * 3 donne 2.4000000000000004.
    expect(computeAmountDue(odd, true, 3, 3)).toBe(2.4);
  });

  it("vaut 0 sans personne", () => {
    expect(computeAmountDue(prices, true, 0, 0)).toBe(0);
  });
});

describe("statusForPayment et balanceDue", () => {
  it("passe de « en attente » à « partiel » puis « payé »", () => {
    expect(statusForPayment(90, 0)).toBe("en_attente");
    expect(statusForPayment(90, 45)).toBe("partiel");
    expect(statusForPayment(90, 90)).toBe("paye");
    expect(statusForPayment(90, 100)).toBe("paye");
  });

  it("calcule le solde sans jamais descendre sous zéro", () => {
    expect(balanceDue(90, 45)).toBe(45);
    expect(balanceDue(90, 120)).toBe(0);
    expect(balanceDue(0.3, 0.1)).toBe(0.2);
  });
});

describe("places et libellés", () => {
  it("compte les tout-petits gratuits dans les places", () => {
    expect(seatsFor({ adults: 2, children: 1 })).toBe(3);
    expect(seatsFor({ adults: 2, children: 1, freeChildren: 2 })).toBe(5);
    expect(seatsFor({ adults: 1, children: 0, freeChildren: null })).toBe(1);
  });

  it("accorde les libellés en français et en anglais", () => {
    expect(peopleLabel(1, 0)).toBe("1 adulte");
    expect(peopleLabel(2, 3, "fr", 1)).toBe("2 adultes + 3 enfants + 1 tout-petit (gratuit)");
    expect(peopleLabel(2, 1, "en", 2)).toBe("2 adults + 1 child + 2 young children (free)");
  });
});

describe("codes et montants saisis", () => {
  it("normalise le code d'un événement", () => {
    expect(normalizeEventCode(" rev26 ")).toBe("REV26");
    expect(normalizeEventCode("R")).toBeNull();
    expect(normalizeEventCode("REV-26")).toBeNull();
    expect(normalizeEventCode(26)).toBeNull();
  });

  it("numérote les reçus sur trois chiffres", () => {
    expect(receiptNumberFor("REV26", 7)).toBe("REC-REV26-007");
    expect(receiptNumberFor("REV26", 123)).toBe("REC-REV26-123");
  });

  it("refuse les montants négatifs, trop grands ou à plus de deux décimales", () => {
    expect(isValidAmount(45.5)).toBe(true);
    expect(isValidAmount(0)).toBe(true);
    expect(isValidAmount(-1)).toBe(false);
    expect(isValidAmount(100001)).toBe(false);
    expect(isValidAmount(10.005)).toBe(false);
    expect(isValidAmount(Number.NaN)).toBe(false);
    expect(isValidAmount("45")).toBe(false);
  });
});
