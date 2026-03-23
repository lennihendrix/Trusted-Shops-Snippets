/**
 * Meta Ads API Service
 * Erstellt und veröffentlicht Meta (Facebook/Instagram) Ads über die Marketing API v21.0
 *
 * Flow: Image Upload → Campaign → Ad Set → Ad Creative → Ad
 */

const META_API_VERSION = "v21.0";
const META_API_BASE = `https://graph.facebook.com/${META_API_VERSION}`;

// Campaign Objectives (Meta API v21+ verwendet OUTCOME_* Format)
export const CAMPAIGN_OBJECTIVES = {
  AWARENESS: "OUTCOME_AWARENESS",
  TRAFFIC: "OUTCOME_TRAFFIC",
  ENGAGEMENT: "OUTCOME_ENGAGEMENT",
  LEADS: "OUTCOME_LEADS",
  APP_PROMOTION: "OUTCOME_APP_PROMOTION",
  SALES: "OUTCOME_SALES",
};

// Call-to-Action Typen
export const CTA_TYPES = [
  "LEARN_MORE",
  "SHOP_NOW",
  "SIGN_UP",
  "DOWNLOAD",
  "GET_OFFER",
  "CONTACT_US",
  "BOOK_NOW",
  "SUBSCRIBE",
  "WATCH_MORE",
  "GET_QUOTE",
  "APPLY_NOW",
  "ORDER_NOW",
  "NO_BUTTON",
];

/**
 * Hilfsfunktion: Meta API Request
 */
async function metaRequest(endpoint, method = "GET", params = {}) {
  const url = `${META_API_BASE}${endpoint}`;

  let response;
  if (method === "GET") {
    const qs = new URLSearchParams(params).toString();
    response = await fetch(`${url}?${qs}`);
  } else {
    response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
  }

  const data = await response.json();

  if (data.error) {
    const err = new Error(data.error.message);
    err.code = data.error.code;
    err.type = data.error.type;
    err.metaError = data.error;
    throw err;
  }

  return data;
}

/**
 * Schritt 1: Bild hochladen
 * Gibt image_hash zurück, der für das Ad Creative benötigt wird.
 *
 * @param {string} adAccountId - z.B. "act_123456789"
 * @param {string} accessToken
 * @param {string} imageBase64 - Base64-kodiertes Bild (ohne data:image/... Prefix)
 * @param {string} imageName - Dateiname, z.B. "banner.jpg"
 */
export async function uploadAdImage(adAccountId, accessToken, imageBase64, imageName = "image.jpg") {
  const data = await metaRequest(`/${adAccountId}/adimages`, "POST", {
    access_token: accessToken,
    bytes: imageBase64,
    name: imageName,
  });

  // API gibt { images: { <name>: { hash, url, ... } } } zurück
  const images = data.images || {};
  const imageKey = Object.keys(images)[0];
  if (!imageKey) throw new Error("Bild-Upload fehlgeschlagen: Kein Hash zurückgegeben.");

  return {
    hash: images[imageKey].hash,
    url: images[imageKey].url,
  };
}

/**
 * Schritt 2: Kampagne erstellen
 *
 * @param {string} adAccountId
 * @param {string} accessToken
 * @param {object} campaignConfig
 *   - name: Kampagnenname
 *   - objective: OUTCOME_AWARENESS | OUTCOME_TRAFFIC | OUTCOME_ENGAGEMENT | ...
 *   - status: ACTIVE | PAUSED (default: PAUSED für Sicherheit)
 *   - special_ad_categories: [] (leer wenn keine Sonderkategorie)
 */
export async function createCampaign(adAccountId, accessToken, campaignConfig) {
  const {
    name,
    objective,
    status = "PAUSED",
    special_ad_categories = [],
  } = campaignConfig;

  return await metaRequest(`/${adAccountId}/campaigns`, "POST", {
    access_token: accessToken,
    name,
    objective,
    status,
    special_ad_categories,
  });
}

/**
 * Schritt 3: Ad Set erstellen
 * Enthält Budget, Targeting, Platzierungen und Zeitplan.
 *
 * @param {string} adAccountId
 * @param {string} accessToken
 * @param {string} campaignId
 * @param {object} adSetConfig
 *   - name: Ad Set Name
 *   - budget_type: "daily" | "lifetime"
 *   - budget_amount: Budget in Cent (z.B. 1000 = 10,00 EUR)
 *   - start_time: ISO-Datum (z.B. "2024-01-15T10:00:00+0100")
 *   - end_time: ISO-Datum (optional, nur bei lifetime budget)
 *   - targeting: Meta Targeting Spec Objekt
 *   - optimization_goal: z.B. "REACH", "LINK_CLICKS", "CONVERSIONS", "LEAD_GENERATION"
 *   - billing_event: z.B. "IMPRESSIONS", "LINK_CLICKS"
 *   - bid_amount: Gebot in Cent (optional)
 *   - status: ACTIVE | PAUSED (default: PAUSED)
 */
export async function createAdSet(adAccountId, accessToken, campaignId, adSetConfig) {
  const {
    name,
    budget_type = "daily",
    budget_amount,
    start_time,
    end_time,
    targeting,
    optimization_goal,
    billing_event = "IMPRESSIONS",
    bid_amount,
    status = "PAUSED",
  } = adSetConfig;

  const params = {
    access_token: accessToken,
    name,
    campaign_id: campaignId,
    status,
    start_time,
    targeting: JSON.stringify(targeting),
    optimization_goal,
    billing_event,
  };

  if (budget_type === "daily") {
    params.daily_budget = budget_amount;
  } else {
    params.lifetime_budget = budget_amount;
    if (end_time) params.end_time = end_time;
  }

  if (bid_amount) params.bid_amount = bid_amount;

  return await metaRequest(`/${adAccountId}/adsets`, "POST", params);
}

/**
 * Schritt 4: Ad Creative erstellen
 * Kombiniert Bild, Texte und CTA zu einem wiederverwendbaren Creative.
 *
 * @param {string} adAccountId
 * @param {string} accessToken
 * @param {string} pageId - Facebook Page ID
 * @param {object} creativeConfig
 *   - name: Creative Name
 *   - image_hash: Hash des hochgeladenen Bildes
 *   - primary_text: Haupttext der Anzeige (max. 125 Zeichen empfohlen)
 *   - headline: Überschrift (max. 40 Zeichen)
 *   - description: Kurzbeschreibung (max. 30 Zeichen, optional)
 *   - link_url: Ziel-URL
 *   - call_to_action_type: z.B. "LEARN_MORE", "SHOP_NOW"
 *   - instagram_actor_id: Instagram Account ID (optional)
 */
export async function createAdCreative(adAccountId, accessToken, pageId, creativeConfig) {
  const {
    name,
    image_hash,
    primary_text,
    headline,
    description = "",
    link_url,
    call_to_action_type = "LEARN_MORE",
    instagram_actor_id,
  } = creativeConfig;

  const objectStorySpec = {
    page_id: pageId,
    link_data: {
      image_hash,
      message: primary_text,
      name: headline,
      link: link_url,
      call_to_action: {
        type: call_to_action_type,
        value: { link: link_url },
      },
    },
  };

  if (description) {
    objectStorySpec.link_data.description = description;
  }

  if (instagram_actor_id) {
    objectStorySpec.instagram_actor_id = instagram_actor_id;
  }

  const params = {
    access_token: accessToken,
    name,
    object_story_spec: JSON.stringify(objectStorySpec),
  };

  return await metaRequest(`/${adAccountId}/adcreatives`, "POST", params);
}

/**
 * Schritt 5: Ad erstellen
 * Verknüpft Ad Set mit Creative → fertige Anzeige.
 *
 * @param {string} adAccountId
 * @param {string} accessToken
 * @param {object} adConfig
 *   - name: Ad Name
 *   - ad_set_id
 *   - creative_id
 *   - status: ACTIVE | PAUSED (default: PAUSED)
 */
export async function createAd(adAccountId, accessToken, adConfig) {
  const { name, ad_set_id, creative_id, status = "PAUSED" } = adConfig;

  return await metaRequest(`/${adAccountId}/ads`, "POST", {
    access_token: accessToken,
    name,
    adset_id: ad_set_id,
    creative: JSON.stringify({ creative_id }),
    status,
  });
}

/**
 * Haupt-Funktion: Komplette Meta Ad in einem Schritt erstellen
 *
 * @param {object} params
 *   - access_token: Meta API Access Token
 *   - ad_account_id: z.B. "act_123456789"
 *   - page_id: Facebook Page ID
 *
 *   Kampagne:
 *   - campaign_name: string
 *   - campaign_objective: "AWARENESS" | "TRAFFIC" | "ENGAGEMENT" | "LEADS" | "APP_PROMOTION" | "SALES"
 *   - special_ad_categories: [] (Standard: leer)
 *
 *   Ad Set:
 *   - ad_set_name: string
 *   - budget_type: "daily" | "lifetime"
 *   - budget_amount: number (in Cent, z.B. 1000 = 10,00 EUR)
 *   - start_time: string (ISO-Datum)
 *   - end_time: string (optional)
 *   - targeting: object (Meta Targeting Spec)
 *   - optimization_goal: string
 *   - billing_event: string
 *
 *   Creative:
 *   - creative_name: string
 *   - image_base64: string (Base64 ohne Prefix)
 *   - image_name: string
 *   - primary_text: string
 *   - headline: string
 *   - description: string (optional)
 *   - link_url: string
 *   - call_to_action_type: string
 *   - instagram_actor_id: string (optional)
 *
 *   Ad:
 *   - ad_name: string
 *   - ad_status: "ACTIVE" | "PAUSED" (default: "PAUSED")
 *
 * @returns {object} { campaign_id, ad_set_id, creative_id, ad_id, image_hash, image_url }
 */
export async function publishMetaAd(params) {
  const {
    access_token,
    ad_account_id,
    page_id,
    // Campaign
    campaign_name,
    campaign_objective,
    special_ad_categories = [],
    // Ad Set
    ad_set_name,
    budget_type = "daily",
    budget_amount,
    start_time,
    end_time,
    targeting,
    optimization_goal,
    billing_event = "IMPRESSIONS",
    bid_amount,
    // Creative
    creative_name,
    image_base64,
    image_name = "image.jpg",
    primary_text,
    headline,
    description = "",
    link_url,
    call_to_action_type = "LEARN_MORE",
    instagram_actor_id,
    // Ad
    ad_name,
    ad_status = "PAUSED",
  } = params;

  const result = {};

  // 1. Bild hochladen
  console.log("[Meta Ads] Schritt 1/5: Bild hochladen...");
  const imageData = await uploadAdImage(ad_account_id, access_token, image_base64, image_name);
  result.image_hash = imageData.hash;
  result.image_url = imageData.url;

  // 2. Kampagne erstellen
  console.log("[Meta Ads] Schritt 2/5: Kampagne erstellen...");
  const objectiveKey = campaign_objective.replace("OUTCOME_", "");
  const mappedObjective = CAMPAIGN_OBJECTIVES[objectiveKey] || campaign_objective;
  const campaign = await createCampaign(ad_account_id, access_token, {
    name: campaign_name,
    objective: mappedObjective,
    status: "PAUSED",
    special_ad_categories,
  });
  result.campaign_id = campaign.id;

  // 3. Ad Set erstellen
  console.log("[Meta Ads] Schritt 3/5: Ad Set erstellen...");
  const adSet = await createAdSet(ad_account_id, access_token, campaign.id, {
    name: ad_set_name,
    budget_type,
    budget_amount,
    start_time,
    end_time,
    targeting,
    optimization_goal,
    billing_event,
    bid_amount,
    status: "PAUSED",
  });
  result.ad_set_id = adSet.id;

  // 4. Ad Creative erstellen
  console.log("[Meta Ads] Schritt 4/5: Ad Creative erstellen...");
  const creative = await createAdCreative(ad_account_id, access_token, page_id, {
    name: creative_name,
    image_hash: imageData.hash,
    primary_text,
    headline,
    description,
    link_url,
    call_to_action_type,
    instagram_actor_id,
  });
  result.creative_id = creative.id;

  // 5. Ad erstellen
  console.log("[Meta Ads] Schritt 5/5: Ad erstellen...");
  const ad = await createAd(ad_account_id, access_token, {
    name: ad_name,
    ad_set_id: adSet.id,
    creative_id: creative.id,
    status: ad_status,
  });
  result.ad_id = ad.id;

  console.log("[Meta Ads] Fertig! Alle Objekte wurden erstellt.");
  return result;
}

/**
 * Standard-Targeting für Deutschland (Beispiel-Preset)
 */
export const TARGETING_PRESETS = {
  germany_all: {
    geo_locations: {
      countries: ["DE"],
    },
    age_min: 18,
    age_max: 65,
  },
  germany_18_35: {
    geo_locations: {
      countries: ["DE"],
    },
    age_min: 18,
    age_max: 35,
  },
  dach_all: {
    geo_locations: {
      countries: ["DE", "AT", "CH"],
    },
    age_min: 18,
    age_max: 65,
  },
};
