// Parcours d'inscription au Réveillon sur /evenements, de bout en bout dans un
// vrai navigateur. Le serveur est simulé : la liste des événements et la
// réponse à l'inscription viennent du test (aucune base, aucun courriel).
import { expect, test, type Page, type Route } from "@playwright/test";

const REVEILLON = {
  id: "evt-reveillon-test",
  title: "Réveillon 2026 (test)",
  description: "Soirée familiale de fin d'année.",
  code: "REV26",
  startsOn: "2026-12-31",
  startTime: "21:30",
  location: "Vitamin Bar, 5320 ch. Queen Mary, Montréal",
  registrationDeadline: "2026-12-20",
  priceNote: null,
  priceMemberAdult: 30,
  priceGuestAdult: 40,
  priceChild: 15,
  freeChildAge: 7,
  interacEmail: "tresorerie@example.org",
  interacQuestion: null,
  interacAnswer: null,
  spotsLeft: 71,
};

type Registration = Record<string, unknown>;

// Simule l'API : toute requête /api non prévue répond 404, pour qu'aucun appel
// ne parte vers un vrai serveur.
async function mockApi(page: Page, onRegister: (body: Registration) => { status: number; body: unknown }) {
  await page.route("**/api/**", async (route: Route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/members/workshops/paid-events") {
      return route.fulfill({ json: { events: [REVEILLON] } });
    }
    if (url.pathname === "/api/members/workshops/paid-event-register") {
      const reply = onRegister(route.request().postDataJSON());
      return route.fulfill({ status: reply.status, json: reply.body });
    }
    return route.fulfill({ status: 404, json: { error: "Not Found" } });
  });
}

// Les nombres et montants s'affichent avec des espaces insécables en fr-CA.
const money = (text: string) => new RegExp(text.replace(/[$.]/g, "\\$&").replace(/ /g, "\\s"));

test("une famille non membre s'inscrit et reçoit les instructions Interac", async ({ page }) => {
  let sent: Registration | null = null;
  await mockApi(page, (body) => {
    sent = body;
    return { status: 200, body: { reference: "REV26-4821", amountDue: 95 } };
  });

  await page.goto("/evenements");
  await expect(page.getByRole("heading", { name: "Réveillon 2026 (test)" })).toBeVisible();

  await page.getByLabel("Nom complet").fill("Awa Test");
  await page.getByLabel("Courriel").fill("awa.test@example.org");
  await page.getByLabel(/^Adultes/).fill("2");
  await page.getByLabel(/^Enfants de 7 à 17 ans/).fill("1");
  await page.getByLabel(/^Enfants de moins de 7 ans/).fill("1");

  // 2 adultes non membres à 40 $ + 1 enfant à 15 $ ; le tout-petit est gratuit.
  await expect(page.getByText(money("95,00 $")).first()).toBeVisible();

  await page.getByRole("button", { name: "Je m'inscris" }).click();

  await expect(page.getByText("Inscription enregistrée !")).toBeVisible();
  await expect(page.getByText("REV26-4821 — Awa Test")).toBeVisible();
  // Le courriel Interac figure dans « Comment ça marche » et dans les instructions de paiement.
  await expect(page.getByText("tresorerie@example.org", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(money("95,00 $")).first()).toBeVisible();

  expect(sent).toMatchObject({
    eventId: REVEILLON.id,
    fullName: "Awa Test",
    email: "awa.test@example.org",
    adults: 2,
    children: 1,
    freeChildren: 1,
    memberSession: null,
  });
});

test("le formulaire refuse une inscription sans participant, sans appeler le serveur", async ({ page }) => {
  let calls = 0;
  await mockApi(page, () => {
    calls += 1;
    return { status: 200, body: {} };
  });

  await page.goto("/evenements");
  await page.getByLabel("Nom complet").fill("Awa Test");
  await page.getByLabel("Courriel").fill("awa.test@example.org");
  await page.getByLabel(/^Adultes/).fill("0");
  await page.getByRole("button", { name: "Je m'inscris" }).click();

  await expect(page.getByRole("alert")).toHaveText("Indiquez au moins un participant.");
  expect(calls).toBe(0);
});

test("un événement complet affiche le message du serveur", async ({ page }) => {
  await mockApi(page, () => ({ status: 409, body: { code: "full", error: "Il ne reste pas assez de places." } }));

  await page.goto("/evenements");
  await page.getByLabel("Nom complet").fill("Awa Test");
  await page.getByLabel("Courriel").fill("awa.test@example.org");
  await page.getByRole("button", { name: "Je m'inscris" }).click();

  await expect(page.getByRole("alert")).toHaveText("Il ne reste pas assez de places.");
  await expect(page.getByText("Inscription enregistrée !")).toHaveCount(0);
});
