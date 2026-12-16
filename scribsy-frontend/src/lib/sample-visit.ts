import type { SOAPNote } from "@/types";

export interface TranscriptLine {
  time?: string;
  speaker?: string;
  text: string;
}

export const SAMPLE_TRANSCRIPT: TranscriptLine[] = [
  { time: "00:12", speaker: "Clinician", text: "What brings you in?" },
  {
    time: "00:15",
    speaker: "Patient",
    text: "I rolled my right ankle playing basketball Saturday. It’s swollen and hurts to walk on.",
  },
  {
    time: "00:31",
    speaker: "Clinician",
    text: "Any numbness or tingling in the foot?",
  },
  {
    time: "00:34",
    speaker: "Patient",
    text: "No, it’s just sore on the outside.",
  },
  {
    time: "02:47",
    speaker: "Clinician",
    text: "Tender over the lateral ligament. No tenderness at the malleolus or the fifth metatarsal.",
  },
  {
    time: "04:12",
    speaker: "Clinician",
    text: "This is a lateral ankle sprain. The Ottawa ankle rules are negative. Rest, ice, compression and elevation; anti-inflammatory medication as tolerated and an ankle brace. Come back if you can’t bear weight or it hasn’t improved in one to two weeks.",
  },
];

export const SAMPLE_SOAP: SOAPNote = {
  subjective:
    "Rolled the right ankle playing basketball on Saturday. Reports swelling and pain when walking. Denies numbness or tingling.",
  objective:
    "Tenderness over the lateral ligament. No tenderness at the malleoli or the fifth metatarsal.",
  assessment: "Right lateral ankle sprain. Ottawa ankle rules negative.",
  plan: "Rest, ice, compression and elevation. Ankle brace and anti-inflammatory medication as tolerated. Return if unable to bear weight or if symptoms do not improve in 1–2 weeks.",
};

export const SOAP_SECTIONS = [
  { key: "subjective", letter: "S", title: "Subjective" },
  { key: "objective", letter: "O", title: "Objective" },
  { key: "assessment", letter: "A", title: "Assessment" },
  { key: "plan", letter: "P", title: "Plan" },
] as const;
