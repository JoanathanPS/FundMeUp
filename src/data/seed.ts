/**
 * Seed data, built by *running the real operations* rather than hand-writing
 * rows. That way the ledger in the seed is guaranteed to balance and every
 * number on screen is reproducible from the domain rules.
 *
 * The same builder feeds the in-browser sandbox and scripts/generate-seed-sql.ts
 * (→ supabase/seed.sql). People and institutions are fictional.
 */
import {
  abandonCampaign,
  createCampaign,
  createPledge,
  createPool,
  donate,
  postUpdate,
  raiseConcern,
  resolveConcern,
  reviewProof,
  submitProof,
  verifyEnrolment,
  type Ctx,
} from '../domain/operations'
import type { Dataset, Institution, Profile } from '../domain/types'

const DAY = 86_400_000
const rupees = (n: number) => Math.round(n * 100)

export function deterministicIds(prefix = 0) {
  let n = 0
  return () => {
    n += 1
    return `00000000-0000-4000-8${prefix.toString(16).padStart(3, '0')}-${n.toString(16).padStart(12, '0')}`
  }
}

export function emptyDataset(): Dataset {
  return { profiles: [], institutions: [], campaigns: [], tranches: [], proofs: [], donations: [], pools: [], ledger: [], updates: [], pledges: [], concerns: [] }
}

export function buildSeed(baseNow: Date = new Date()): Dataset {
  const ds = emptyDataset()
  const id = deterministicIds()
  let clock = baseNow.getTime()
  const at = (daysAgo: number, hour = 10) => {
    const d = new Date(baseNow.getTime() - daysAgo * DAY)
    d.setUTCHours(hour, (daysAgo * 37) % 60, 0, 0)
    clock = d.getTime()
  }
  const ctx: Ctx = { now: () => new Date(clock).toISOString(), id }
  const date = (daysFromNow: number) => new Date(baseNow.getTime() + daysFromNow * DAY).toISOString().slice(0, 10)

  /* institutions */
  const inst = (name: string, city: string, state: string, emailDomain: string, kind: Institution['kind']): Institution => {
    const i = { id: id(), name, city, state, emailDomain, kind }
    ds.institutions.push(i)
    return i
  }
  const malabarTech = inst('Malabar Institute of Technology', 'Kozhikode', 'Kerala', 'malabartech.ac.in', 'college')
  const vembanadMed = inst('Vembanad Medical College', 'Kottayam', 'Kerala', 'vembanadmed.ac.in', 'college')
  const kaveriUniv = inst('Kaveri Institute of Engineering', 'Tiruchirappalli', 'Tamil Nadu', 'kaveri-eng.ac.in', 'university')
  const gangaUniv = inst('Ganga Valley University', 'Patna', 'Bihar', 'gangavalley.ac.in', 'university')
  const deccanDesign = inst('Deccan School of Design', 'Pune', 'Maharashtra', 'deccandesign.ac.in', 'college')
  const hooghlyLaw = inst('Hooghly Law College', 'Kolkata', 'West Bengal', 'hooghlylaw.ac.in', 'college')
  const charminarNursing = inst('Charminar College of Nursing', 'Hyderabad', 'Telangana', 'charminarnursing.ac.in', 'college')
  inst('Nilgiri Arts & Science College', 'Coimbatore', 'Tamil Nadu', 'nilgiriarts.ac.in', 'college')
  inst('Sahyadri Polytechnic', 'Mysuru', 'Karnataka', 'sahyadripoly.ac.in', 'college')

  /* people */
  const person = (p: Omit<Profile, 'id' | 'createdAt' | 'interests'> & Partial<Pick<Profile, 'interests'>>): Profile => {
    const prof: Profile = { id: id(), createdAt: ctx.now(), interests: { fields: [], states: [] }, ...p }
    ds.profiles.push(prof)
    return prof
  }
  at(200)
  const ananya = person({ displayName: 'Ananya Krishnan', role: 'student', email: 'ananya.k@malabartech.ac.in', bio: 'Second-year CS. Builds Malayalam speech tools.', city: 'Kozhikode', state: 'Kerala' })
  const faiz = person({ displayName: 'Mohammed Faiz', role: 'student', email: 'faiz.m@vembanadmed.ac.in', bio: 'MBBS student, first in family to study medicine.', city: 'Kottayam', state: 'Kerala' })
  const lakshmi = person({ displayName: 'Lakshmi Murugan', role: 'student', email: 'lakshmi.m@kaveri-eng.ac.in', bio: 'Mechanical engineering, works weekends at her father’s lathe shop.', city: 'Tiruchirappalli', state: 'Tamil Nadu' })
  const ravi = person({ displayName: 'Ravi Paswan', role: 'student', email: 'ravi.paswan@gmail.com', bio: 'BSc Physics. Tutors children in his village every evening.', city: 'Patna', state: 'Bihar' })
  const sneha = person({ displayName: 'Sneha Patil', role: 'student', email: 'sneha.p@deccandesign.ac.in', bio: 'Product design, focused on assistive devices.', city: 'Pune', state: 'Maharashtra' })
  const arjun = person({ displayName: 'Arjun Das', role: 'student', email: 'arjun.das@hooghlylaw.ac.in', bio: 'Law student volunteering at a legal-aid clinic.', city: 'Kolkata', state: 'West Bengal' })
  const fathima = person({ displayName: 'Fathima Begum', role: 'student', email: 'fathima.b@charminarnursing.ac.in', bio: 'BSc Nursing, final year.', city: 'Hyderabad', state: 'Telangana' })

  const meera = person({ displayName: 'Meera Iyer', role: 'donor', email: 'meera@example.com', bio: 'Engineer in Bengaluru. Funds one student a year.', city: 'Bengaluru', state: 'Karnataka', interests: { fields: ['Computer Science', 'Engineering'], states: ['Kerala', 'Tamil Nadu'] } })
  const karthik = person({ displayName: 'Karthik Rao', role: 'donor', email: 'karthik@example.com', bio: '', city: 'Chennai', state: 'Tamil Nadu', interests: { fields: ['Engineering'], states: ['Tamil Nadu'] } })
  const priya = person({ displayName: 'Dr. Priya Nair', role: 'donor', email: 'priya@example.com', bio: 'Paediatrician. Sponsors the First-Gen Medicine Fund.', city: 'Kochi', state: 'Kerala', interests: { fields: ['Medicine', 'Nursing'], states: [] } })
  const northwind = person({ displayName: 'Northwind Alumni Circle', role: 'donor', email: 'circle@example.com', bio: 'Alumni of a Kochi software company giving back.', city: 'Kochi', state: 'Kerala', interests: { fields: ['Computer Science', 'Engineering', 'Sciences'], states: ['Kerala', 'Tamil Nadu'] } })
  const rohan = person({ displayName: 'Rohan Mehta', role: 'donor', email: 'rohan@example.com', bio: '', city: 'Mumbai', state: 'Maharashtra', interests: { fields: ['Design', 'Law'], states: ['Maharashtra'] } })
  const sara = person({ displayName: 'Sara Thomas', role: 'donor', email: 'sara@example.com', bio: '', city: 'Delhi', state: 'Delhi', interests: { fields: ['Sciences', 'Humanities'], states: ['Bihar', 'Odisha'] } })
  const asha = person({ displayName: 'Dr. Asha Varghese', role: 'verifier', email: 'asha@fundmeup.org', bio: 'Former registrar. Reviews proofs and enrolment documents.', city: 'Thrissur', state: 'Kerala' })

  /* matching pools */
  at(150)
  createPool(ds, ctx, northwind, {
    name: 'Kerala & TN STEM Match',
    description: 'Every rupee given to a STEM student in Kerala or Tamil Nadu is matched 1:1, up to ₹25,000 per student.',
    budget: rupees(200_000),
    ratio: 1,
    capPerCampaign: rupees(25_000),
    fields: ['Computer Science', 'Engineering', 'Sciences'],
    states: ['Kerala', 'Tamil Nadu'],
  })
  at(140)
  createPool(ds, ctx, priya, {
    name: 'First-Gen Medicine Fund',
    description: 'Adds 50 paise to every rupee for medicine and nursing students anywhere in India.',
    budget: rupees(100_000),
    ratio: 0.5,
    capPerCampaign: rupees(20_000),
    fields: ['Medicine', 'Nursing'],
    states: [],
  })

  const story = (...paras: string[]) => paras.join('\n\n')

  /* ---------- Ananya: active, tranche 1 released, tranche 2 in review */
  at(120)
  const cAnanya = createCampaign(ds, ctx, ananya, {
    title: 'Finishing my CS degree and shipping Malayalam voice tools',
    summary: 'Fees for my remaining semesters, released one semester at a time.',
    story: story(
      'I’m Ananya, a second-year Computer Science student at Malabar Institute of Technology. My father drives an auto-rickshaw in Kozhikode and my mother runs a tailoring unit from home. We covered my first year with a gold loan that we are still repaying.',
      'Outside class I build open-source speech recognition for Malayalam — the kind of tool my grandmother could use to send voice messages that turn into text. Two of my models are used by a local library for reading assistance.',
      'Each milestone below is one semester’s fees. The college has a fee account, so released money goes straight there. I will post my marks and the fee receipt after every semester.',
    ),
    field: 'Computer Science',
    program: 'B.Tech Computer Science',
    yearOfStudy: 2,
    institutionId: malabarTech.id,
    payoutTo: 'institution',
    pledgeForward: true,
    tranches: [
      { title: 'Semester 3 fees', purpose: 'Tuition and exam fees for semester 3', amount: rupees(42_000), dueDate: date(-90) },
      { title: 'Semester 4 fees', purpose: 'Tuition and exam fees for semester 4', amount: rupees(42_000), dueDate: date(20) },
      { title: 'Semester 5 fees', purpose: 'Tuition, lab and exam fees', amount: rupees(45_000), dueDate: date(200) },
      { title: 'Laptop for final project', purpose: 'A machine that can train speech models', amount: rupees(38_000), dueDate: date(260) },
    ],
  })
  at(118)
  verifyEnrolment(ds, ctx, asha, { campaignId: cAnanya.id })
  at(117)
  donate(ds, ctx, meera, { campaignId: cAnanya.id, amount: rupees(15_000), message: 'For the speech models. Keep shipping!' })
  at(115)
  donate(ds, ctx, karthik, { campaignId: cAnanya.id, amount: rupees(3_000) })
  at(112)
  donate(ds, ctx, null, { campaignId: cAnanya.id, amount: rupees(4_000), guestName: 'A teacher from Thrissur' })
  at(100)
  submitProof(ds, ctx, ananya, { campaignId: cAnanya.id, fileName: 'sem3-fee-receipt.pdf', fileHash: 'a3f1c9e0b47d2a6e81f05c3b9d7e4a2f61c8b0d93e57a14f2c6b8d0e9f1a3c5b7', fileSize: 184_220, mimeType: 'application/pdf', fileRef: null, claimedAmount: rupees(42_000), note: 'Official receipt from the accounts office, stamped.' })
  at(98)
  reviewProof(ds, ctx, asha, { proofId: ds.proofs.at(-1)!.id, approve: true, note: 'Receipt matches the college fee schedule.' })
  at(96)
  postUpdate(ds, ctx, ananya, { campaignId: cAnanya.id, body: 'Semester 3 fees are paid — thank you. I scored 8.9 SGPA and our Malayalam ASR model just crossed 1,000 downloads.', trancheId: ds.tranches.find((t) => t.campaignId === cAnanya.id && t.seq === 1)!.id })
  at(60)
  donate(ds, ctx, meera, { campaignId: cAnanya.id, amount: rupees(10_000), message: 'Semester 4, here we go.' })
  at(45)
  donate(ds, ctx, null, { campaignId: cAnanya.id, amount: rupees(1_000), anonymous: true })
  at(30)
  donate(ds, ctx, sara, { campaignId: cAnanya.id, amount: rupees(2_500) })
  at(18)
  donate(ds, ctx, karthik, { campaignId: cAnanya.id, amount: rupees(12_000), message: 'Matched my bonus to it.' })
  at(9)
  donate(ds, ctx, priya, { campaignId: cAnanya.id, amount: rupees(11_500) })
  at(6)
  submitProof(ds, ctx, ananya, { campaignId: cAnanya.id, fileName: 'sem4-fee-demand.pdf', fileHash: '5d2e8a1f9c4b07e3a6d1f8c2b5e09a7d4c1f6e3b8a2d5c09f7e4b1a8d3c6f2e9', fileSize: 162_004, mimeType: 'application/pdf', fileRef: null, claimedAmount: rupees(42_000), note: 'Fee demand note for semester 4 from the accounts office.' })
  at(4)
  postUpdate(ds, ctx, ananya, { campaignId: cAnanya.id, body: 'Semester 4 is fully funded! I’ve uploaded the fee demand note — once it’s verified the college gets paid directly.' })

  /* ---------- Faiz: medicine, matched by Priya's pool */
  at(90)
  const cFaiz = createCampaign(ds, ctx, faiz, {
    title: 'Becoming the first doctor in my family',
    summary: 'Second-year MBBS fees and hostel, paid to the college in two halves.',
    story: story(
      'My name is Faiz and I am in my second year of MBBS at Vembanad Medical College. I got in through the state entrance exam with rank 1,412. My father is a fisherman in Ponnani; in the monsoon months there is no income at all.',
      'The government quota covers part of tuition, but hostel, books and the remaining fee add up to more than my family earns in a year. I tutor juniors in anatomy to cover food.',
      'I’ve split the year into two milestones. The college will receive the money directly, and I’ll share my internal assessment marks after each.',
    ),
    field: 'Medicine',
    program: 'MBBS',
    yearOfStudy: 2,
    institutionId: vembanadMed.id,
    payoutTo: 'institution',
    pledgeForward: true,
    tranches: [
      { title: 'First half of year 2', purpose: 'Tuition balance and hostel, June–November', amount: rupees(60_000), dueDate: date(-10) },
      { title: 'Second half of year 2', purpose: 'Tuition balance, hostel and books, December–May', amount: rupees(55_000), dueDate: date(150) },
    ],
  })
  at(88)
  verifyEnrolment(ds, ctx, asha, { campaignId: cFaiz.id })
  at(85)
  donate(ds, ctx, rohan, { campaignId: cFaiz.id, amount: rupees(12_000) })
  at(70)
  donate(ds, ctx, meera, { campaignId: cFaiz.id, amount: rupees(8_000), message: 'Rooting for you, doctor.' })
  at(50)
  donate(ds, ctx, null, { campaignId: cFaiz.id, amount: rupees(5_000), guestName: 'Nurses of Ward 7' })
  at(20)
  donate(ds, ctx, karthik, { campaignId: cFaiz.id, amount: rupees(4_000) })
  at(12)
  postUpdate(ds, ctx, faiz, { campaignId: cFaiz.id, body: 'Finished my pharmacology internals with 78%. ₹16,500 left to unlock the first half — thank you to everyone who has given so far.' })

  /* ---------- Lakshmi: engineering, STEM match, nearly unlocking */
  at(75)
  const cLakshmi = createCampaign(ds, ctx, lakshmi, {
    title: 'Mechanical engineering, one semester at a time',
    summary: 'Final two semesters plus a CNC certification course.',
    story: story(
      'I’m Lakshmi, final-year Mechanical Engineering at Kaveri Institute of Engineering. On weekends I run the lathe at my father’s workshop in Tiruchirappalli — it’s where I learned to love machines.',
      'My scholarship from the state was delayed for two years running, and the college will not release my hall ticket with fees unpaid. I want to finish on time and take the CNC programming certification that local manufacturers hire for.',
      'Every rupee is matched by the STEM pool right now, so your gift goes twice as far.',
    ),
    field: 'Engineering',
    program: 'B.E. Mechanical',
    yearOfStudy: 4,
    institutionId: kaveriUniv.id,
    payoutTo: 'institution',
    pledgeForward: false,
    tranches: [
      { title: 'Semester 7 fees', purpose: 'Tuition and exam fees', amount: rupees(38_000), dueDate: date(14) },
      { title: 'Semester 8 fees', purpose: 'Tuition and exam fees', amount: rupees(38_000), dueDate: date(170) },
      { title: 'CNC certification', purpose: 'Course and exam at the regional tool room', amount: rupees(18_000), dueDate: date(220) },
    ],
  })
  at(70)
  donate(ds, ctx, karthik, { campaignId: cLakshmi.id, amount: rupees(6_000), message: 'From a fellow Trichy engineer.' })
  at(40)
  donate(ds, ctx, meera, { campaignId: cLakshmi.id, amount: rupees(5_000) })
  at(15)
  donate(ds, ctx, null, { campaignId: cLakshmi.id, amount: rupees(5_000), guestName: 'Workshop customer' })
  at(9)
  postUpdate(ds, ctx, lakshmi, { campaignId: cLakshmi.id, body: 'Placed second in the college design-for-manufacture contest with a jig I built at the workshop. ₹6,000 to go for semester 7.' })

  /* ---------- Ravi: physics, Bihar, early, no institutional email */
  at(25)
  createCampaign(ds, ctx, ravi, {
    title: 'Physics degree for the evening-school teacher',
    summary: 'Third-year BSc fees and a used laptop for online lab work.',
    story: story(
      'I’m Ravi, a BSc Physics student at Ganga Valley University in Patna. Every evening I teach maths and science to about 30 children in my village, for free, under the panchayat building light.',
      'I want to become a physics teacher at a government school. My family farms two bighas of land; this year’s flood took most of the paddy.',
      'I don’t have a college email yet (the university hasn’t issued them), so I’ve asked for my enrolment to be checked manually.',
    ),
    field: 'Sciences',
    program: 'B.Sc Physics (Hons)',
    yearOfStudy: 3,
    institutionId: gangaUniv.id,
    payoutTo: 'institution',
    pledgeForward: true,
    tranches: [
      { title: 'Year 3 fees', purpose: 'University and exam fees', amount: rupees(14_000), dueDate: date(40) },
      { title: 'Used laptop', purpose: 'For online lab simulations and teaching', amount: rupees(22_000), dueDate: date(90) },
    ],
  })
  at(20)
  donate(ds, ctx, sara, { campaignId: ds.campaigns.at(-1)!.id, amount: rupees(4_000), message: 'Teachers like you change villages.' })

  /* ---------- Sneha: design, student payout */
  at(55)
  const cSneha = createCampaign(ds, ctx, sneha, {
    title: 'Designing low-cost assistive grips',
    summary: 'Studio fees and prototyping materials for my final-year project.',
    story: story(
      'I’m Sneha, a product design student at Deccan School of Design. My younger brother has cerebral palsy, and most adaptive cutlery in India is imported and costs ₹3,000 or more.',
      'My final-year project is a set of 3D-printed grips that cost under ₹200 to make. I need studio fees and filament, resin and testing sessions with an occupational therapist.',
      'The prototyping milestone is paid to me directly because it covers purchases from several suppliers; I will post every bill.',
    ),
    field: 'Design',
    program: 'B.Des Product Design',
    yearOfStudy: 4,
    institutionId: deccanDesign.id,
    payoutTo: 'student',
    pledgeForward: false,
    tranches: [
      { title: 'Final-year studio fees', purpose: 'Studio and jury fees', amount: rupees(30_000), dueDate: date(30) },
      { title: 'Prototyping materials', purpose: 'Filament, resin, OT testing sessions', amount: rupees(12_000), dueDate: date(100) },
    ],
  })
  at(50)
  donate(ds, ctx, rohan, { campaignId: cSneha.id, amount: rupees(9_000), message: 'Love the brief.' })
  at(22)
  donate(ds, ctx, null, { campaignId: cSneha.id, amount: rupees(3_000), anonymous: true })

  /* ---------- Fathima: completed */
  at(180)
  const cFathima = createCampaign(ds, ctx, fathima, {
    title: 'Final year of nursing school',
    summary: 'Last-year fees for my BSc Nursing, then straight to work at a district hospital.',
    story: story(
      'I’m Fathima, a final-year BSc Nursing student in Hyderabad. My mother is a domestic worker and raised three of us on her own.',
      'I’ve already been offered a staff nurse position at a district hospital, conditional on finishing my degree this year. This campaign covers my final-year fees and clinical posting costs.',
      'Thank you for helping me cross the finish line.',
    ),
    field: 'Nursing',
    program: 'B.Sc Nursing',
    yearOfStudy: 4,
    institutionId: charminarNursing.id,
    payoutTo: 'institution',
    pledgeForward: true,
    tranches: [
      { title: 'Final-year fees', purpose: 'Tuition and university exam fees', amount: rupees(32_000), dueDate: date(-120) },
      { title: 'Clinical posting', purpose: 'Travel and uniforms for rural posting', amount: rupees(8_000), dueDate: date(-60) },
    ],
  })
  at(178)
  verifyEnrolment(ds, ctx, asha, { campaignId: cFathima.id })
  at(175)
  donate(ds, ctx, priya, { campaignId: cFathima.id, amount: rupees(10_000) })
  at(170)
  donate(ds, ctx, rohan, { campaignId: cFathima.id, amount: rupees(8_000) })
  at(165)
  donate(ds, ctx, null, { campaignId: cFathima.id, amount: rupees(4_000), guestName: 'Hyderabad Hospital staff' })
  at(150)
  donate(ds, ctx, sara, { campaignId: cFathima.id, amount: rupees(5_000) })
  at(140)
  submitProof(ds, ctx, fathima, { campaignId: cFathima.id, fileName: 'final-year-receipt.jpg', fileHash: 'c71e4b2a9d05f8e3a1c6b9d2e7f04a3b8c5d1e6f9a2b7c0d4e8f1a5b9c3d6e2f', fileSize: 412_880, mimeType: 'image/jpeg', fileRef: null, claimedAmount: rupees(32_000), note: 'Receipt from the college office.' })
  at(138)
  reviewProof(ds, ctx, asha, { proofId: ds.proofs.at(-1)!.id, approve: true, note: 'Verified with the college office by phone.' })
  at(110)
  submitProof(ds, ctx, fathima, { campaignId: cFathima.id, fileName: 'posting-bills.pdf', fileHash: '0b9a8c7d6e5f4a3b2c1d0e9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b', fileSize: 96_210, mimeType: 'application/pdf', fileRef: null, claimedAmount: rupees(8_300), note: 'Bus passes and uniform bills.' })
  at(108)
  reviewProof(ds, ctx, asha, { proofId: ds.proofs.at(-1)!.id, approve: true, note: 'Within 10%; bills attached.' })
  at(60)
  postUpdate(ds, ctx, fathima, { campaignId: cFathima.id, body: 'I passed my final exams and started as a staff nurse at the district hospital in Vikarabad last week. I’ve pledged to fund the next nursing student once I’m settled.' })

  /* ---------- Arjun: closed early — refunds flow back */
  at(130)
  const cArjun = createCampaign(ds, ctx, arjun, {
    title: 'Law school and the legal-aid clinic',
    summary: 'Third-year LLB fees while I keep volunteering at the clinic.',
    story: story(
      'I’m Arjun, a third-year LLB student in Kolkata. Three evenings a week I help at a legal-aid clinic for tenants facing eviction.',
      'My family runs a small tea stall near Sealdah. These milestones cover my remaining fees.',
      'If I get a state merit scholarship I will close this campaign so everything still in escrow goes back to donors.',
    ),
    field: 'Law',
    program: 'LLB',
    yearOfStudy: 3,
    institutionId: hooghlyLaw.id,
    payoutTo: 'institution',
    pledgeForward: false,
    tranches: [
      { title: 'Semester 5 fees', purpose: 'Tuition', amount: rupees(20_000), dueDate: date(-40) },
      { title: 'Semester 6 fees', purpose: 'Tuition', amount: rupees(20_000), dueDate: date(60) },
    ],
  })
  at(125)
  donate(ds, ctx, rohan, { campaignId: cArjun.id, amount: rupees(12_000) })
  at(110)
  donate(ds, ctx, null, { campaignId: cArjun.id, amount: rupees(9_000), guestName: 'Clinic volunteer' })
  at(95)
  submitProof(ds, ctx, arjun, { campaignId: cArjun.id, fileName: 'sem5-receipt.pdf', fileHash: '9f8e7d6c5b4a39281706f5e4d3c2b1a0918273645f4e3d2c1b0a9f8e7d6c5b4a', fileSize: 120_400, mimeType: 'application/pdf', fileRef: null, claimedAmount: rupees(20_000), note: 'Semester 5 receipt.' })
  at(93)
  reviewProof(ds, ctx, asha, { proofId: ds.proofs.at(-1)!.id, approve: true, note: 'OK.' })
  at(35)
  postUpdate(ds, ctx, arjun, { campaignId: cArjun.id, body: 'Big news: I was awarded the state merit scholarship for my final semester! I’m closing the campaign so the unused ₹1,000 goes back to you. Thank you all.' })
  at(34)
  abandonCampaign(ds, ctx, arjun, { campaignId: cArjun.id, reason: 'student received a state scholarship' })

  /* ---------- milestone pledges: give automatically each time a milestone unlocks */
  at(50)
  createPledge(ds, ctx, meera, { campaignId: cAnanya.id, amountPerMilestone: rupees(2_000) })
  at(40)
  createPledge(ds, ctx, karthik, { campaignId: cLakshmi.id, amountPerMilestone: rupees(1_500) })

  /* ---------- concerns: donors ask, a verifier answers in public */
  at(92)
  const releasedArjun = ds.tranches.find((t) => t.campaignId === cArjun.id && t.seq === 1)!
  raiseConcern(ds, ctx, rohan, {
    campaignId: cArjun.id,
    trancheId: releasedArjun.id,
    body: 'The receipt says “Sem V/VI” — was this money for semester 5 only, or both semesters?',
  })
  at(90)
  resolveConcern(ds, ctx, asha, {
    concernId: ds.concerns.at(-1)!.id,
    outcome: 'dismissed',
    note: 'Called the college office: the receipt template covers both semesters, but the amount paid (₹20,000) is semester 5 tuition only.',
  })
  at(8)
  raiseConcern(ds, ctx, karthik, {
    campaignId: cFaiz.id,
    body: 'Could the college confirm the hostel portion of the first milestone? The amount looks higher than the fee schedule I found online.',
  })

  return ds
}
