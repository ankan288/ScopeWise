import { blank, type Key, type Row, type Change } from './domain'

type Profile = [RegExp, Partial<Record<Key, string>>]
const profiles: Profile[] = [
  [/school|স্কুল|বিদ্যালয়|বিদ্যালয়|bidyaloy/i, {
    scope: 'Do families need admissions information, notices or a parent portal?',
    pages: 'Which admissions, class and notice pages should we include?',
    commerce: 'Will families apply or pay fees online, or will both stay offline?',
    acceptance: 'What should parents be able to access without signing in?',
    content: 'Who will publish notices and update admissions information?',
  }],
  [/dental|dentist|clinic|ক্লিনিক|ডেন্টাল/i, {
    scope: 'Should patients request an appointment or book an available slot?',
    commerce: 'Should patients book or pay a deposit online?',
    acceptance: 'Where should a patient enquiry arrive and what confirmation should the patient see?',
    pages: 'Which treatments, practitioners and location pages should we include?',
  }],
  [/restaurant|resturant|রেস্তোরাঁ|রেস্টুরেন্ট/i, {
    pages: 'Which pages should show menus, locations and contact options?',
    commerce: 'Should diners only browse the menu, or also order and pay online?',
    content: 'Who will update menu prices and availability?',
    acceptance: 'How should a diner contact the restaurant from a phone?',
  }],
  [/photograph|ফটোগ্রাফ/i, {
    pages: 'Which galleries and photography packages should we include?',
    commerce: 'Should visitors book a shoot or pay a deposit online?',
    content: 'Who selects the images and confirms permission to publish them?',
  }],
  [/clothing|apparel|fashion|পোশাক|জামা/i, {
    pages: 'Which collections and size guides should shoppers see?',
    commerce: 'Should shoppers place orders and pay online or contact the store?',
    acceptance: 'How should size, colour and stock choices work on mobile?',
  }],
  [/\bgym\b|fitness|জিম/i, {
    pages: 'Which classes, trainers and membership plans need pages?',
    commerce: 'Should members book classes and pay membership fees online?',
    acceptance: 'What should a member see after requesting a trial?',
  }],
]

export function intakeRows(text: string): Row[] {
  const questions = profiles.find(([pattern]) => pattern.test(text))?.[1]
  return blank().map(row => ({ ...row, question: questions?.[row.field] ?? row.question }))
}

export function reviewQuestion(row: Row, change?: Change) {
  if (change?.status === 'pending_review' || (!change && row.status === 'confirmed')) return null
  return change?.question || row.question
}

export function reviewLabel(row: Row, change?: Change) {
  if (change?.status === 'pending_review') return 'Review'
  return change?.status ?? row.status
}
