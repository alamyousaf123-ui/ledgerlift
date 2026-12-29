(() => {
  const GA_ID = "G-Z47TZR3MS6";
  const GOOGLE_ADS_ID = "AW-18661049904";
  const CONSENT_KEY = "ledgerlift_analytics_consent_v1";
  const CONSENT_DATE_KEY = "ledgerlift_analytics_consent_at";
  const MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;
  let panel;
  let launcher;
  let status;

  function readChoice() {
    try {
      const choice = localStorage.getItem(CONSENT_KEY);
      const savedAt = Number(localStorage.getItem(CONSENT_DATE_KEY) || 0);
      if (!savedAt || Date.now() - savedAt > MAX_AGE_MS) {
        localStorage.removeItem(CONSENT_KEY);
        localStorage.removeItem(CONSENT_DATE_KEY);
        return null;
      }
      return choice === "granted" || choice === "denied" ? choice : null;
    } catch (_) {
      return null;
    }
  }

  function gtag() {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(arguments);
  }

  function clearGoogleAnalyticsCookies() {
    const names = document.cookie.split(";").map((item) => item.trim().split("=")[0]);
    names.forEach((name) => {
      if (name === "_ga" || name === "_gid" || name.indexOf("_ga_") === 0) {
        document.cookie = name + "=; Max-Age=0; path=/; SameSite=Lax";
        document.cookie = name + "=; Max-Age=0; path=/; domain=" + location.hostname + "; SameSite=Lax";
      }
    });
  }

  function enableGoogleAnalytics() {
    window["ga-disable-" + GA_ID] = false;

    if (window.__ledgerLiftGaLoaded) {
      gtag("consent", "update", {
        analytics_storage: "granted",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied"
      });
      return;
    }

    window.dataLayer = window.dataLayer || [];
    window.gtag = gtag;
    gtag("consent", "default", {
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied"
    });
    gtag("consent", "update", {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied"
    });
    gtag("js", new Date());
    gtag("config", GA_ID, {
      send_page_view: true,
      allow_google_signals: false,
      allow_ad_personalization_signals: false
    });
    // Load the Google Ads destination through the same Google tag. Advertising
    // storage remains denied unless the visitor separately grants it.
    gtag("config", GOOGLE_ADS_ID, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false
    });

    const script = document.createElement("script");
    script.id = "ledgerlift-google-analytics";
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(GA_ID);
    document.head.appendChild(script);
    window.__ledgerLiftGaLoaded = true;
  }

  function disableGoogleAnalytics() {
    window["ga-disable-" + GA_ID] = true;
    if (typeof window.gtag === "function") {
      gtag("consent", "update", {
        analytics_storage: "denied",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied"
      });
    }
    clearGoogleAnalyticsCookies();
  }

  function saveChoice(choice) {
    try {
      localStorage.setItem(CONSENT_KEY, choice);
      localStorage.setItem(CONSENT_DATE_KEY, String(Date.now()));
    } catch (_) {
      if (status) {
        status.textContent = "Your browser could not save this choice, so optional analytics will remain off.";
      }
      disableGoogleAnalytics();
      return;
    }

    if (choice === "granted") enableGoogleAnalytics();
    else disableGoogleAnalytics();

    if (panel) panel.hidden = true;
    if (launcher) launcher.hidden = false;
  }

  function makeButton(label, className, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
  }

  function render() {
    if (!document.body || document.getElementById("ledgerlift-cookie-panel")) return;

    panel = document.createElement("section");
    panel.id = "ledgerlift-cookie-panel";
    panel.className = "ledgerlift-cookie-panel";
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "Analytics preferences");

    const copy = document.createElement("div");
    copy.className = "ledgerlift-cookie-copy";

    const heading = document.createElement("h2");
    heading.textContent = "Your privacy choices";

    const message = document.createElement("p");
    message.append(
      "LedgerLift uses necessary browser storage to remember your choice. With your permission, Google Analytics and Vercel Web Analytics measure visits so we can improve the website. Optional analytics stays off unless you choose to allow it. You can change your choice at any time. "
    );

    const policyLink = document.createElement("a");
    policyLink.href = "/privacy.html";
    policyLink.textContent = "Read our analytics and cookie notice.";
    message.appendChild(policyLink);

    status = document.createElement("p");
    status.className = "ledgerlift-cookie-status";
    status.setAttribute("aria-live", "polite");

    copy.append(heading, message, status);

    const actions = document.createElement("div");
    actions.className = "ledgerlift-cookie-actions";
    actions.append(
      makeButton("Accept analytics", "ledgerlift-cookie-accept", () => saveChoice("granted")),
      makeButton("Reject optional analytics", "ledgerlift-cookie-reject", () => saveChoice("denied"))
    );

    panel.append(copy, actions);
    document.body.appendChild(panel);

    launcher = makeButton("Cookie settings", "ledgerlift-cookie-launcher", () => {
      panel.hidden = false;
      launcher.hidden = true;
      const reject = panel.querySelector(".ledgerlift-cookie-reject");
      if (reject) reject.focus();
    });
    launcher.hidden = true;
    launcher.setAttribute("aria-label", "Change analytics preferences");
    document.body.appendChild(launcher);

    const choice = readChoice();
    if (choice === "granted") {
      panel.hidden = true;
      launcher.hidden = false;
      enableGoogleAnalytics();
    } else if (choice === "denied") {
      panel.hidden = true;
      launcher.hidden = false;
      disableGoogleAnalytics();
    } else {
      panel.hidden = false;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", render, { once: true });
  } else {
    render();
  }
})();