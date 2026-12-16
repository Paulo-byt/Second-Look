import { SCAM_TYPE_LABEL, type ScamType } from "@/lib/verdict/scam-type";

/**
 * The scam guide (/scams): eight common scams, each with a built-in example (data/test-messages.json,
 * `guide: true`) that "Try this example" loads into the checker (/?example=<id>) with its stored
 * result. Ids are the page anchors. Pure data, client-safe.
 * Keep the advice in line with the checker's own steps (lib/verdict/text.ts).
 */
export const SCAM_TAGS = ["Banking", "Payments", "Codes & logins", "Crypto", "Delivery", "Jobs", "Family & friends"] as const;
export type ScamTag = (typeof SCAM_TAGS)[number];

export interface ScamEntry {
  /** Anchor id on /scams. */
  id: string;
  type: ScamType;
  title: string;
  /** One sentence, for cards. */
  summary: string;
  /** How it works: 2–3 short lines. */
  how: string[];
  redFlags: string[];
  whatToDo: string[];
  tags: ScamTag[];
  /** Built-in example id (data/test-messages.json). */
  exampleId: string;
}

export const SCAMS: readonly ScamEntry[] = [
  {
    id: "parcel-fee",
    type: "parcel_fee",
    title: SCAM_TYPE_LABEL.parcel_fee,
    summary: "A “courier” says your parcel is stuck until you pay a small fee through a link.",
    how: [
      "A text names a real courier and says a delivery failed.",
      "A small fee or an address update is needed “within hours”.",
      "The link leads to a copy of the courier's site that takes your card details.",
    ],
    redFlags: ["A link that isn't the courier's own website", "A tiny fee with a short deadline", "You weren't expecting a parcel"],
    whatToDo: [
      "Don't open the link or enter any details on it.",
      "Track the parcel yourself on the courier's own app or website.",
      "If you entered card details, call your bank on the number on your card.",
    ],
    tags: ["Delivery", "Payments"],
    exampleId: "courier-fee",
  },
  {
    id: "account-suspension",
    type: "account_suspension",
    title: SCAM_TYPE_LABEL.account_suspension,
    summary: "Your bank or payment account, BVN or NIN is “suspended” or “limited” unless you verify through a link today.",
    how: [
      "A message names your bank or payment app and says your account, BVN or NIN is blocked, limited or incomplete.",
      "It threatens permanent restriction within hours.",
      "The “verify” link collects your login, card or OTP.",
    ],
    redFlags: ["A link on a look-alike domain", "A threat with a deadline", "A request for an OTP, PIN or password"],
    whatToDo: [
      "Don't open the link or enter any details on it.",
      "Open your bank's app yourself, or call the number on your card.",
      "Never share an OTP, PIN or password. No real bank asks for it.",
    ],
    tags: ["Banking", "Codes & logins"],
    exampleId: "paypal-limited",
  },
  {
    id: "fake-credit-alert",
    type: "fake_credit_alert",
    title: SCAM_TYPE_LABEL.fake_credit_alert,
    summary: "A credit alert says money arrived, so you send goods, change or a “refund”.",
    how: [
      "A buyer “pays” and a credit alert SMS or screenshot arrives.",
      "It looks exactly like your bank's alerts.",
      "No money ever landed, and the goods or refund are gone.",
    ],
    redFlags: ["Pressure to release goods right away", "An overpayment and a request to send back the difference", "An alert from an unfamiliar sender"],
    whatToDo: [
      "Check your balance in your bank's app before you release anything.",
      "Treat an alert as unconfirmed until the money shows in your account.",
    ],
    tags: ["Banking", "Payments"],
    exampleId: "fake-credit-alert",
  },
  {
    id: "new-number",
    type: "new_number",
    title: SCAM_TYPE_LABEL.new_number,
    summary: "Someone “close to you” has a new number and needs money urgently, quietly.",
    how: [
      "A message from an unknown number says it's your mum, child or friend on a new line.",
      "There's an emergency and money is needed now.",
      "It asks you to keep it quiet and pay into an account you don't know.",
    ],
    redFlags: ["A new number you didn't expect", "Urgency and secrecy", "Payment to an unfamiliar account"],
    whatToDo: [
      "Call them on the number you already have before sending anything.",
      "Ask something only they would know.",
      "Don't send money because of this message.",
    ],
    tags: ["Family & friends", "Payments"],
    exampleId: "mum-new-number",
  },
  {
    id: "fake-investment",
    type: "fake_investment",
    title: SCAM_TYPE_LABEL.fake_investment,
    summary: "Withdrawal “proof” from other people gets you to deposit into a platform that stops paying.",
    how: [
      "Someone shares their big withdrawal and a receipt screenshot.",
      "The platform promises daily or guaranteed returns.",
      "Small early payouts build trust; larger deposits can't be withdrawn.",
    ],
    redFlags: ["Guaranteed or fixed daily returns", "Screenshots of other people's payouts", "Referral links and pressure to join now"],
    whatToDo: [
      "Don't deposit money. Platforms that show big withdrawals to get new deposits usually stop paying once you've paid in.",
      "Screenshots of receipts are easy to fake; they prove nothing.",
    ],
    tags: ["Crypto", "Payments"],
    exampleId: "usdt-miner-testimony",
  },
  {
    id: "job-fee",
    type: "job_fee",
    title: SCAM_TYPE_LABEL.job_fee,
    summary: "An easy, well-paid remote job is yours once you pay a training or registration fee.",
    how: [
      "You're “shortlisted” for a job you never applied for.",
      "The pay is high and no experience is needed.",
      "A fee for training, a kit or registration comes first.",
    ],
    redFlags: ["A fee before you start", "Pay that's too good for the work", "Chat-only hiring on WhatsApp or Telegram"],
    whatToDo: ["Real employers don't charge you to get a job. Don't pay the fee.", "Look the company up yourself, not through the message."],
    tags: ["Jobs", "Payments"],
    exampleId: "job-upfront-fee",
  },
  {
    id: "prize-airdrop",
    type: "fake_prize",
    title: SCAM_TYPE_LABEL.fake_prize,
    summary: "You've “won” a prize or crypto airdrop: claim it by paying a fee or connecting your wallet.",
    how: [
      "A message says you won a reward or an airdrop from a known brand.",
      "Claiming needs a fee, your card or your wallet's recovery phrase.",
      "The claim page drains the account or the wallet.",
    ],
    redFlags: ["A prize for a draw you didn't enter", "A fee to collect it", "Any request for a recovery phrase"],
    whatToDo: [
      "Never pay a fee to claim a prize.",
      "Never share a recovery phrase, PIN or password. No real company will ask for it.",
    ],
    tags: ["Crypto", "Codes & logins"],
    exampleId: "airdrop-prize",
  },
  {
    id: "call-forwarding",
    type: "call_forwarding",
    title: SCAM_TYPE_LABEL.call_forwarding,
    summary: "A “reward” asks you to dial a code that secretly forwards your calls to a stranger.",
    how: [
      "A message dressed as a network reward asks you to dial a code.",
      "Codes like **21*number# forward all your calls to that number.",
      "The scammer then receives your bank's verification calls and takes over accounts.",
    ],
    redFlags: ["A code starting with ** or *21*, *61*, *62*, *67*", "A phone number inside the code", "A reward that needs you to dial"],
    whatToDo: ["Don't dial the code.", "If you already did, dial ##002# to cancel all call forwarding."],
    tags: ["Codes & logins", "Payments"],
    exampleId: "call-forward",
  },
];

export const scamById = (id: string) => SCAMS.find((s) => s.id === id) ?? null;
