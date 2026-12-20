/** Whole-app translation via the Google Translate website widget. */
export const LANGUAGES: { code: string; label: string }[] = [
  ["en","English"],["bn","বাংলা"],["hi","हिन्दी"],["ur","اردو"],["ar","العربية"],["es","Español"],["fr","Français"],
  ["de","Deutsch"],["pt","Português"],["ru","Русский"],["zh-CN","中文 (简体)"],["zh-TW","中文 (繁體)"],["ja","日本語"],
  ["ko","한국어"],["it","Italiano"],["tr","Türkçe"],["fa","فارسی"],["id","Bahasa Indonesia"],["ms","Bahasa Melayu"],
  ["th","ไทย"],["vi","Tiếng Việt"],["nl","Nederlands"],["pl","Polski"],["uk","Українська"],["ro","Română"],
  ["el","Ελληνικά"],["cs","Čeština"],["sv","Svenska"],["hu","Magyar"],["fi","Suomi"],["da","Dansk"],["no","Norsk"],
  ["he","עברית"],["sk","Slovenčina"],["bg","Български"],["hr","Hrvatski"],["sr","Српски"],["sl","Slovenščina"],
  ["lt","Lietuvių"],["lv","Latviešu"],["et","Eesti"],["is","Íslenska"],["ga","Gaeilge"],["cy","Cymraeg"],
  ["sq","Shqip"],["mk","Македонски"],["bs","Bosanski"],["be","Беларуская"],["ka","ქართული"],["hy","Հայերեն"],
  ["az","Azərbaycan"],["kk","Қазақ"],["uz","Oʻzbek"],["ky","Кыргызча"],["tg","Тоҷикӣ"],["tk","Türkmen"],["mn","Монгол"],
  ["ne","नेपाली"],["si","සිංහල"],["ta","தமிழ்"],["te","తెలుగు"],["ml","മലയാളം"],["kn","ಕನ್ನಡ"],["mr","मराठी"],
  ["gu","ગુજરાતી"],["pa","ਪੰਜਾਬੀ"],["or","ଓଡ଼ିଆ"],["as","অসমীয়া"],["sd","سنڌي"],["ps","پښتو"],["my","မြန်မာ"],
  ["km","ខ្មែរ"],["lo","ລາວ"],["tl","Filipino"],["jw","Basa Jawa"],["su","Basa Sunda"],["sw","Kiswahili"],
  ["am","አማርኛ"],["so","Soomaali"],["ha","Hausa"],["yo","Yorùbá"],["ig","Igbo"],["zu","isiZulu"],["xh","isiXhosa"],
  ["af","Afrikaans"],["mg","Malagasy"],["rw","Kinyarwanda"],["ny","Chichewa"],["sn","Shona"],["st","Sesotho"],
  ["ca","Català"],["eu","Euskara"],["gl","Galego"],["mt","Malti"],["lb","Lëtzebuergesch"],["fy","Frysk"],
  ["co","Corsu"],["la","Latina"],["eo","Esperanto"],["ku","Kurdî"],["ug","ئۇيغۇرچە"],["yi","ייִדיש"],
  ["haw","ʻŌlelo Hawaiʻi"],["sm","Samoan"],["mi","Māori"],["ht","Kreyòl Ayisyen"],["hmn","Hmong"],["ceb","Cebuano"],
].map(([code, label]) => ({ code: code as string, label: label as string }));

export function languageLabel(code: string) {
  return LANGUAGES.find((l) => l.code === code)?.label ?? "English";
}

function applyCookies(code: string) {
  if (typeof window === "undefined") return;
  const host = window.location.hostname;
  if (!code || code === "en") {
    const past = ";expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/";
    document.cookie = `googtrans=${past}`;
    document.cookie = `googtrans=${past};domain=${host}`;
    document.cookie = `googtrans=${past};domain=.${host}`;
    return;
  }
  const valAuto = `/auto/${code}`;
  const valEn = `/en/${code}`;
  document.cookie = `googtrans=${valAuto};path=/`;
  document.cookie = `googtrans=${valAuto};path=/;domain=${host}`;
  document.cookie = `googtrans=${valEn};path=/`;
  document.cookie = `googtrans=${valEn};path=/;domain=${host}`;
}

function triggerCombo(code: string): boolean {
  try {
    const select = document.querySelector<HTMLSelectElement>(".goog-te-combo");
    if (select) {
      select.value = code === "en" ? "" : code;
      select.dispatchEvent(new Event("change"));
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

/** Save chosen language and switch */
export function changeLanguage(code: string) {
  try {
    if (code === "en") {
      localStorage.removeItem("app_language");
    } else {
      localStorage.setItem("app_language", code);
    }
  } catch {
    /* ignore */
  }

  applyCookies(code);
  document.documentElement.lang = code;

  // Try immediate in-page switch first
  const triggered = triggerCombo(code);

  // Reload after a brief delay so cookies and native WebView state are safely saved
  setTimeout(() => {
    window.location.reload();
  }, triggered && code !== "en" ? 300 : 150);
}

/** Call once on app start. Always loads the script so translation works immediately. */
export function initAppLanguage() {
  if (typeof window === "undefined") return;
  let code = "en";
  try {
    code = localStorage.getItem("app_language") || "en";
  } catch {
    /* ignore */
  }

  applyCookies(code);
  document.documentElement.lang = code;

  // Ensure hidden translate holder exists
  let holder = document.getElementById("google_translate_element");
  if (!holder) {
    holder = document.createElement("div");
    holder.id = "google_translate_element";
    holder.style.display = "none";
    document.body.appendChild(holder);
  }

  // Register init callback
  (window as unknown as Record<string, unknown>)["googleTranslateElementInit"] = () => {
    try {
      const g = (window as unknown as {
        google?: {
          translate?: {
            TranslateElement: new (o: object, id: string) => unknown;
          };
        };
      }).google;
      if (g?.translate) {
        new g.translate.TranslateElement(
          { pageLanguage: "en", autoDisplay: false },
          "google_translate_element"
        );
        // If non-English language was active, trigger combo when ready
        if (code !== "en") {
          let attempts = 0;
          const interval = setInterval(() => {
            attempts++;
            if (triggerCombo(code) || attempts > 25) {
              clearInterval(interval);
            }
          }, 150);
        }
      }
    } catch {
      /* ignore */
    }
  };

  if (!document.getElementById("google-translate-script")) {
    const s = document.createElement("script");
    s.id = "google-translate-script";
    s.src = "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
    s.async = true;
    document.body.appendChild(s);
  }
}
