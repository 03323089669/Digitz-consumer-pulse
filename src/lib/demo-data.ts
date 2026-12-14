import type { Emotion, Language, Sentiment } from "./types";

/**
 * Demo mode content: three fictional brands and pre-labelled comment pools.
 * All names are invented; data is clearly labelled "Demo data" in the UI.
 */

export interface DemoComment {
  text: string;
  s: Sentiment;
  i: number; // intensity
  l: Language;
  th: string[];
  e: Emotion[];
  scam?: boolean;
  boycott?: boolean;
  ts?: number; // mentioned timestamp (seconds)
  en: string; // English summary
  w?: number; // sampling weight
}

export interface DemoBrand {
  key: string;
  brand: string;
  competitors: string[];
  title: string;
  channel: string;
  durationSeconds: number;
  views: number;
  likes: number;
  days: number; // how long it has been tracked
  total: number; // comments to seed
  /** fraction of comments in the last 2 hours drawn from the "crisis" pool */
  crisisShare?: number;
  normal: DemoComment[];
  crisis?: DemoComment[];
}

const food: DemoBrand = {
  key: "food",
  brand: "Zaiqa Snacks",
  competitors: ["Crunchy Bites", "Desi Munch"],
  title: "Zaiqa Masala Crunch – Naya Zaiqa, Wohi Josh! (Official Launch TVC)",
  channel: "Zaiqa Snacks Official",
  durationSeconds: 145,
  views: 1_284_000,
  likes: 38_400,
  days: 5,
  total: 520,
  normal: [
    { text: "Yaar ye masala crunch to zabardast hai 🔥 kal hi try kiya", s: "positive", i: 4, l: "roman_urdu", th: ["Product/Taste/Design"], e: ["joy"], en: "This masala crunch is amazing, tried it yesterday.", w: 6 },
    { text: "Taste bohat acha hai lekin 50 rupay mein packet bohat chota hai", s: "mixed", i: 3, l: "roman_urdu", th: ["Product/Taste/Design", "Price"], e: ["joy"], en: "Taste is great but the pack is too small for Rs 50.", w: 5 },
    { text: "1:23 pe awaaz kharab hai, music ne dialogue cover kar diya", s: "negative", i: 3, l: "roman_urdu", th: ["Sound"], e: ["anger"], ts: 83, en: "At 1:23 the audio is bad; music covers the dialogue.", w: 3 },
    { text: "1:23 wala part dobara suno, voice bilkul clear nahi", s: "negative", i: 2, l: "roman_urdu", th: ["Sound"], e: ["none"], ts: 83, en: "Listen to the 1:23 part again, the voice isn't clear.", w: 2 },
    { text: "0:42 pe jo bachi chips khaati hai uska reaction 😂😂 cute", s: "positive", i: 4, l: "roman_urdu", th: ["Creative"], e: ["joy"], ts: 42, en: "The little girl's reaction at 0:42 is cute.", w: 3 },
    { text: "The jingle at 0:15 is stuck in my head already", s: "positive", i: 3, l: "english", th: ["Creative"], e: ["joy"], ts: 15, en: "The jingle at 0:15 is catchy.", w: 3 },
    { text: "Mehnga hai yaar, Crunchy Bites isi price mein double deta hai", s: "negative", i: 3, l: "roman_urdu", th: ["Price"], e: ["anger"], en: "It's expensive; Crunchy Bites gives double at the same price.", w: 4 },
    { text: "ہمارے علاقے میں ابھی تک دستیاب نہیں ہے، کب آئے گا؟", s: "neutral", i: 2, l: "urdu", th: ["Availability"], e: ["none"], en: "Not available in our area yet, when will it come?", w: 3 },
    { text: "ذائقہ بہت زبردست ہے، بچوں کو بہت پسند آیا", s: "positive", i: 4, l: "urdu", th: ["Product/Taste/Design"], e: ["joy"], en: "The taste is great, kids loved it.", w: 4 },
    { text: "Packaging ka design bohat fresh lag raha hai, love the green", s: "positive", i: 3, l: "mixed", th: ["Product/Taste/Design"], e: ["joy"], en: "Packaging design looks fresh, loves the green.", w: 3 },
    { text: "Is it halal certified? Ingredients list nahi mili", s: "neutral", i: 2, l: "mixed", th: ["Trust/Scam"], e: ["none"], en: "Asks if it's halal certified; couldn't find ingredients.", w: 2 },
    { text: "2:05 pe jo end shot hai wo bilkul Desi Munch ke ad jaisa hai, copy?", s: "negative", i: 2, l: "roman_urdu", th: ["Creative"], e: ["surprise"], ts: 125, en: "End shot at 2:05 looks like a copy of a competitor's ad.", w: 2 },
    { text: "Wah kya packet hai, khola to aadha hawa 🙄", s: "negative", i: 3, l: "roman_urdu", th: ["Quality", "Price"], e: ["anger"], en: "Sarcastic: opened the pack and it was half air.", w: 3 },
    { text: "Best snack launch this year honestly. Spicy level perfect", s: "positive", i: 4, l: "english", th: ["Product/Taste/Design"], e: ["joy"], en: "Best snack launch this year; spice level perfect.", w: 4 },
    { text: "Karachi mein har shop pe mil raha hai 👍", s: "positive", i: 2, l: "roman_urdu", th: ["Availability"], e: ["joy"], en: "Available at every shop in Karachi.", w: 2 },
    { text: "Delivery app pe order kiya tha, 3 din baad bhi nahi aya", s: "negative", i: 3, l: "roman_urdu", th: ["Delivery"], e: ["anger"], en: "Ordered on a delivery app; hasn't arrived after 3 days.", w: 2 },
    { text: "Ad ki music kis ne banayi? 🎶", s: "neutral", i: 1, l: "roman_urdu", th: ["Creative"], e: ["none"], en: "Asks who made the ad's music.", w: 2 },
    { text: "MashaAllah bohat pyari ad hai, family ke sath dekhne wali", s: "positive", i: 4, l: "roman_urdu", th: ["Creative"], e: ["joy"], en: "Lovely family-friendly ad.", w: 3 },
    { text: "0:42 ki shot itni achi lighting, DOP ko salam", s: "positive", i: 3, l: "roman_urdu", th: ["Creative"], e: ["joy"], ts: 42, en: "Great lighting in the 0:42 shot.", w: 1 },
    { text: "Flavour thora zyada namkeen hai mere liye", s: "negative", i: 2, l: "roman_urdu", th: ["Product/Taste/Design"], e: ["none"], en: "Flavour is a bit too salty for me.", w: 2 },
  ],
};

const auto: DemoBrand = {
  key: "auto",
  brand: "Rahbar Motors",
  competitors: ["Saffar Auto", "Mehran Wheels"],
  title: "Rahbar Care – Free Service Week | Aap ki gaari, hamari zimmedari",
  channel: "Rahbar Motors Pakistan",
  durationSeconds: 98,
  views: 412_000,
  likes: 6_100,
  days: 7,
  total: 640,
  crisisShare: 0.85,
  normal: [
    { text: "Service week ka idea acha hai, booking kaise karni hai?", s: "positive", i: 2, l: "roman_urdu", th: ["Service"], e: ["trust"], en: "Good idea; asks how to book.", w: 4 },
    { text: "Lahore dealership ka staff bohat cooperative tha last time", s: "positive", i: 3, l: "roman_urdu", th: ["Service"], e: ["trust"], en: "Lahore dealership staff was very cooperative.", w: 3 },
    { text: "Parts ki price kam karo phir service ki baat karo", s: "negative", i: 3, l: "roman_urdu", th: ["Price"], e: ["anger"], en: "Reduce parts prices first.", w: 3 },
    { text: "0:30 pe jo workshop dikhaya hai wo asal mein aisa saaf nahi hota 😂", s: "negative", i: 2, l: "roman_urdu", th: ["Service", "Trust/Scam"], e: ["surprise"], ts: 30, en: "The workshop shown at 0:30 isn't that clean in reality.", w: 2 },
    { text: "Good initiative. Hope Islamabad branch is included.", s: "positive", i: 2, l: "english", th: ["Service"], e: ["trust"], en: "Good initiative; hopes Islamabad is included.", w: 3 },
    { text: "مفت سروس اچھی بات ہے لیکن اپوائنٹمنٹ نہیں ملتی", s: "mixed", i: 3, l: "urdu", th: ["Service"], e: ["anger"], en: "Free service is nice but appointments are unavailable.", w: 3 },
    { text: "Engine oil change free hai ya sirf checkup?", s: "neutral", i: 1, l: "roman_urdu", th: ["Service"], e: ["none"], en: "Asks if oil change is free or only the checkup.", w: 3 },
  ],
  crisis: [
    { text: "Wah kya service hai, 3 ghantay intezar ke baad bola kal aana 👏👏", s: "negative", i: 5, l: "roman_urdu", th: ["Service"], e: ["anger"], en: "Sarcastic: waited 3 hours then told to come tomorrow.", w: 5 },
    { text: "Free service ke naam pe 18000 ka bill bana diya, ye dhoka hai", s: "negative", i: 5, l: "roman_urdu", th: ["Price", "Trust/Scam"], e: ["anger"], scam: true, en: "Got an Rs 18,000 bill in the name of free service; calls it a fraud.", w: 5 },
    { text: "Gaari service ke baad AC kaam nahi kar raha. Workshop walon ne kuch kharab kar diya", s: "negative", i: 4, l: "roman_urdu", th: ["Quality", "Service"], e: ["anger"], en: "AC stopped working after the service; blames the workshop.", w: 4 },
    { text: "Boycott Rahbar until they fix their dealers. Sab share karo", s: "negative", i: 5, l: "mixed", th: ["Service"], e: ["anger"], boycott: true, en: "Calls for a boycott until dealers are fixed.", w: 3 },
    { text: "یہ اشتہار جھوٹ ہے، ورکشاپ میں کوئی سنتا ہی نہیں", s: "negative", i: 4, l: "urdu", th: ["Service", "Trust/Scam"], e: ["anger"], en: "This ad is a lie; nobody listens at the workshop.", w: 3 },
    { text: "0:30 pe jo smile kar ke gaari receive kar rahe hain, reality mein wohi log phone nahi uthate", s: "negative", i: 4, l: "roman_urdu", th: ["Service"], e: ["anger"], ts: 30, en: "The smiling staff at 0:30 don't answer phones in reality.", w: 3 },
    { text: "Helpline pe 45 min hold. Pathetic customer care", s: "negative", i: 4, l: "english", th: ["Service"], e: ["anger"], en: "45 minutes on hold at the helpline.", w: 3 },
    { text: "Mera bhi same masla, Karachi Shahrah-e-Faisal branch ne extra parts daal diye bill mein", s: "negative", i: 4, l: "roman_urdu", th: ["Price", "Trust/Scam"], e: ["anger"], scam: true, en: "Same issue; branch added extra parts to the bill.", w: 3 },
    { text: "1:10 pe 'zimmedari' bol rahe ho, zimmedari lo phir 😡", s: "negative", i: 4, l: "roman_urdu", th: ["Trust/Scam"], e: ["anger"], ts: 70, en: "You say 'responsibility' at 1:10; then take responsibility.", w: 2 },
    { text: "Saffar Auto ki service is se 10 guna behtar hai, shift ho raha hoon", s: "negative", i: 4, l: "roman_urdu", th: ["Service"], e: ["anger"], en: "Competitor's service is far better; switching.", w: 2 },
  ],
};

const fintech: DemoBrand = {
  key: "fintech",
  brand: "PaySaath",
  competitors: ["KhataPay", "Sahulat Wallet"],
  title: "Fraud Alert: PaySaath kabhi aap se OTP nahi maangta | Stay Safe",
  channel: "PaySaath",
  durationSeconds: 75,
  views: 236_000,
  likes: 9_800,
  days: 3,
  total: 380,
  normal: [
    { text: "Bohat zaroori video, mere abbu ko kal hi aisi call aayi thi", s: "positive", i: 3, l: "roman_urdu", th: ["Trust/Scam"], e: ["trust"], en: "Very important video; father got such a call yesterday.", w: 6 },
    { text: "Mere account se 25000 nikal gaye, helpline koi jawab nahi de rahi", s: "negative", i: 5, l: "roman_urdu", th: ["Trust/Scam", "Service"], e: ["fear", "anger"], scam: true, en: "Rs 25,000 taken from account; helpline not responding.", w: 4 },
    { text: "0:22 pe jo number dikhaya wo official hai? Confirm karein", s: "neutral", i: 2, l: "roman_urdu", th: ["Trust/Scam"], e: ["none"], ts: 22, en: "Asks if the number shown at 0:22 is official.", w: 4 },
    { text: "Thank you for the awareness. Please make an Urdu version for elders", s: "positive", i: 3, l: "english", th: ["Creative"], e: ["trust"], en: "Thanks; asks for an Urdu version for elders.", w: 3 },
    { text: "فراڈ والے آپ کے نام سے میسج کرتے ہیں، آپ لوگ کچھ کرتے کیوں نہیں؟", s: "negative", i: 4, l: "urdu", th: ["Trust/Scam"], e: ["anger"], scam: true, en: "Fraudsters message in your name; why don't you act?", w: 4 },
    { text: "App ka new update slow hai, login mein 2 minute lagte hain", s: "negative", i: 3, l: "roman_urdu", th: ["Quality"], e: ["anger"], en: "New app update is slow; login takes 2 minutes.", w: 3 },
    { text: "0:48 pe jo tips hain wo sab ko share karo 🙏", s: "positive", i: 3, l: "roman_urdu", th: ["Trust/Scam"], e: ["trust"], ts: 48, en: "Share the tips at 0:48 with everyone.", w: 3 },
    { text: "Ye video bhi fake to nahi? 😅 aajkal kuch pata nahi chalta", s: "neutral", i: 2, l: "roman_urdu", th: ["Trust/Scam"], e: ["fear"], en: "Jokes: is this video fake too?", w: 2 },
    { text: "Refund 2 hafte se pending hai, ticket number bhi diya", s: "negative", i: 4, l: "roman_urdu", th: ["Service"], e: ["anger"], en: "Refund pending for 2 weeks despite a ticket.", w: 3 },
    { text: "KhataPay ne bhi aisi video banayi thi, good that you did too", s: "positive", i: 2, l: "english", th: ["Creative"], e: ["trust"], en: "Competitor did a similar video; glad PaySaath did too.", w: 2 },
    { text: "Wah, OTP na do lekin SIM swap ka kya? Woh to aap ki system ki ghalti hai", s: "negative", i: 4, l: "roman_urdu", th: ["Trust/Scam"], e: ["anger"], en: "Sarcastic: what about SIM swap, which is the system's fault?", w: 2 },
    { text: "Bohat clear explain kiya, shukriya PaySaath ❤️", s: "positive", i: 4, l: "roman_urdu", th: ["Creative"], e: ["joy", "trust"], en: "Explained very clearly, thanks.", w: 4 },
    { text: "شکریہ، یہ معلومات بہت ضروری تھی", s: "positive", i: 3, l: "urdu", th: ["Trust/Scam"], e: ["trust"], en: "Thanks, this information was important.", w: 3 },
  ],
};

export const DEMO_BRANDS: DemoBrand[] = [food, auto, fintech];

export function pickWeighted<T extends { w?: number }>(pool: T[], rnd: () => number): T {
  const total = pool.reduce((s, c) => s + (c.w ?? 1), 0);
  let r = rnd() * total;
  for (const c of pool) {
    r -= c.w ?? 1;
    if (r <= 0) return c;
  }
  return pool[pool.length - 1];
}

/** Deterministic PRNG so seeded demo data looks the same on every machine. */
export function mulberry32(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Negative burst used by "Simulate spike" (works for any brand). */
export const SPIKE_POOL: DemoComment[] = [
  { text: "Bilkul bakwas experience, paise zaya ho gaye 😡", s: "negative", i: 5, l: "roman_urdu", th: ["Quality", "Price"], e: ["anger"], en: "Terrible experience, money wasted.", w: 4 },
  { text: "Customer care koi jawab hi nahi deta, 2 din se call kar raha hoon", s: "negative", i: 4, l: "roman_urdu", th: ["Service"], e: ["anger"], en: "Customer care hasn't answered for 2 days.", w: 4 },
  { text: "This is a scam. They took my money and blocked me", s: "negative", i: 5, l: "english", th: ["Trust/Scam"], e: ["anger", "fear"], scam: true, en: "Claims scam: money taken and blocked.", w: 3 },
  { text: "Boycott karo sab, ye log customers ki izzat nahi karte", s: "negative", i: 5, l: "roman_urdu", th: ["Service"], e: ["anger"], boycott: true, en: "Calls for a boycott; says customers are disrespected.", w: 2 },
  { text: "Wah kya quality hai, pehle hi din toot gaya 👏", s: "negative", i: 4, l: "roman_urdu", th: ["Quality"], e: ["anger"], en: "Sarcastic: broke on the first day.", w: 3 },
  { text: "بہت ہی گھٹیا سروس، دوبارہ کبھی نہیں", s: "negative", i: 5, l: "urdu", th: ["Service"], e: ["anger"], en: "Very poor service, never again.", w: 2 },
  { text: "Delivery 1 hafta late aur ab refund bhi nahi de rahe", s: "negative", i: 4, l: "roman_urdu", th: ["Delivery"], e: ["anger"], en: "Delivery a week late and no refund.", w: 3 },
  { text: "1:23 pe jo claim kiya wo jhoot hai", s: "negative", i: 4, l: "roman_urdu", th: ["Trust/Scam"], e: ["anger"], ts: 83, en: "The claim made at 1:23 is a lie.", w: 2 },
];
