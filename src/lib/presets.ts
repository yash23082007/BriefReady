export interface Preset {
  id: string;
  label: string;
  description: string;
  text: string;
}

export const PRESETS: Preset[] = [
  {
    id: "dental",
    label: "Dental Clinic (Vague + Conflict)",
    description: "Vague scope, anaphoric integration, budget conflict",
    text: "Hey, we need a modern website for our dental clinic quickly. Patients should be able to book appointments, and keep it simple. Also make sure it connects with our existing stuff and works great on mobile. Budget around 25k, maybe 40k if needed.",
  },
  {
    id: "hinglish",
    label: "Hinglish Freelance App (Code-Mixed)",
    description: "Code-mixed Hindi/English, vague timeline & budget",
    text: "Bhai ek simple food delivery app bana do college campus ke liye, jaldi chahiye next month tak. Students order kar sakein aur admin sab handle kare. Design Swiggy jaisa modern rakhna. Payment online hona chahiye aur budget reasonable rakhna.",
  },
  {
    id: "event",
    label: "Clean Event Microsite (Mostly Confirmed)",
    description: "Concrete dates, deliverables, constraints",
    text: "We need a 3-page static website for our annual design workshop on 15 Feb 2027 (Home, Schedule, Register link to Google Form). Our team will supply all copy, logo SVG, and speaker photos by 25 Jan 2027. Must work on Chrome/Safari mobile and desktop. Domain already purchased on Namecheap; host on Vercel free tier.",
  },
];
