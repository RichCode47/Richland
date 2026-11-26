const socialContactAreas = [...document.querySelectorAll("[data-social-contact]")];
const whatsappIconUrl = "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.7.2/svgs/brands/whatsapp.svg";
const facebookIconUrl = "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.7.2/svgs/brands/facebook.svg";

function createSocialLink({ href, iconUrl, label, network, external = true }) {
  const link = document.createElement("a");
  link.className = `social-contact-link ${network}-contact-link`;
  link.href = href;
  link.setAttribute("aria-label", label);
  if (external) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }

  const icon = document.createElement("img");
  icon.src = iconUrl;
  icon.alt = "";
  icon.width = 22;
  icon.height = 22;
  link.append(icon);
  link.append(document.createTextNode(label));
  return link;
}

function formatPhone(number) {
  return number === "+260960902626" ? "+260 960 902 626" : "+260 970 782 181";
}

function validFacebookUrl(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:"
      || !["facebook.com", "www.facebook.com", "m.facebook.com"].includes(url.hostname)
      || url.pathname === "/" || url.username || url.password) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

function showSocialLinks(settings) {
  const whatsappNumber = settings.whatsappEnabled === true
    ? settings.whatsappNumber
    : null;
  const whatsappDigits = typeof whatsappNumber === "string"
    ? whatsappNumber.replace(/\D/g, "")
    : "";
  const whatsappAvailable = ["260960902626", "260970782181"].includes(whatsappDigits);
  const facebookPageUrl = validFacebookUrl(settings.facebookPageUrl);
  const links = [];

  if (settings.contactLinksVisible === true) {
    if (whatsappAvailable) {
      const message = encodeURIComponent(settings.whatsappMessage);
      links.push(createSocialLink({
        href: `https://wa.me/${whatsappDigits}?text=${message}`,
        iconUrl: whatsappIconUrl,
        network: "whatsapp",
        label: `WhatsApp ${formatPhone(whatsappNumber)}`,
      }));
    }
    if (facebookPageUrl) {
      links.push(createSocialLink({
        href: facebookPageUrl,
        iconUrl: facebookIconUrl,
        network: "facebook",
        label: "KPOU on Facebook",
      }));
    }

    for (const area of socialContactAreas) {
      area.replaceChildren(...links.map((link) => link.cloneNode(true)));
      if (links.length === 0) {
        const note = document.createElement("p");
        note.className = "social-contact-note";
        note.textContent = "WhatsApp availability has not been confirmed for either KPOU number. Please call the university.";
        area.append(note);
      }
    }
  }

  if (settings.socialButtonsVisible === true && whatsappAvailable) {
    const floatingLink = createSocialLink({
      href: `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(settings.whatsappMessage)}`,
      iconUrl: whatsappIconUrl,
      network: "whatsapp",
      label: "WhatsApp KPOU",
    });
    floatingLink.classList.add("whatsapp-floating");
    floatingLink.setAttribute("aria-label", `Chat with KPOU on WhatsApp at ${formatPhone(whatsappNumber)}`);
    document.body.classList.add("has-whatsapp-floating");
    document.body.append(floatingLink);
  }
}

async function loadSocialSettings() {
  try {
    const response = await fetch("/api/social-settings", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.message || result.error?.message || result.error || `Social settings request failed (${response.status}).`);
    }
    if (!result || !result.settings || typeof result.settings !== "object") {
      throw new Error("The social settings response has an invalid format.");
    }
    showSocialLinks(result.settings);
  } catch (error) {
    console.error("Could not load KPOU social settings:", error);
    for (const area of socialContactAreas) {
      const note = document.createElement("p");
      note.className = "social-contact-note";
      note.textContent = "Social media links are temporarily unavailable. Please use the listed phone numbers.";
      area.replaceChildren(note);
    }
  }
}

loadSocialSettings();
