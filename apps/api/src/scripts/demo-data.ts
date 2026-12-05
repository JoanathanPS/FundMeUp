import type { ScholarshipMetadata } from "@fundmeup/shared";
import { makePdf, type PdfLine } from "../lib/pdf";

/** Fictional demo students. The UI labels every one of them as a demo. */
export const DEMO_STUDENTS: (ScholarshipMetadata & { bps: number[]; goalEth: string; program: string })[] = [
  {
    studentName: "Priya Raman",
    title: "First in my family to study engineering",
    story:
      "My father drives an auto-rickshaw in Madurai and my mother stitches blouses from home. I cleared JEE Advanced with a rank under 3,000 and got into Computer Science at IIT Madras. The tuition waiver covers part of it; this covers the rest of first year, so I can stop doing night tuitions and actually study.",
    institution: "IIT Madras",
    program: "B.Tech Computer Science",
    location: "Madurai, Tamil Nadu",
    milestones: [
      { title: "Semester 1 fees", description: "Tuition and exam fees for the July semester." },
      { title: "Semester 2 fees", description: "Released after semester 1 results are in." },
      { title: "Laptop and books", description: "A refurbished laptop and the core textbooks." },
    ],
    bps: [4000, 4000, 2000],
    goalEth: "0.004",
  },
  {
    studentName: "Arjun Mehta",
    title: "Hostel and fees for mechanical engineering",
    story:
      "I'm from a village 80 km from Udaipur. The nearest engineering college is a 3-hour bus ride each way, so without a hostel seat I can't attend. I want to work on low-cost farm machinery; my uncle lost two fingers to a thresher.",
    institution: "NIT Tiruchirappalli",
    program: "B.Tech Mechanical Engineering",
    location: "Rajsamand, Rajasthan",
    milestones: [
      { title: "Semester fees", description: "Tuition for the first semester." },
      { title: "Hostel fees", description: "One year of hostel and mess charges." },
    ],
    bps: [6000, 4000],
    goalEth: "0.0024",
  },
  {
    studentName: "Fatima Sheikh",
    title: "A master's in data science, finished on time",
    story:
      "I worked two years at a call centre to save for my master's. Halfway through, my savings ran out after my mother's surgery. I need two more semesters to finish; my thesis is on predicting crop prices for small farmers in Telangana.",
    institution: "University of Hyderabad",
    program: "M.Sc Data Science",
    location: "Hyderabad, Telangana",
    milestones: [
      { title: "Admission fee", description: "Re-registration for the second year." },
      { title: "Semester 3 results", description: "Released once semester 3 marks are published." },
      { title: "Semester 4 fees", description: "Final semester and thesis submission." },
    ],
    bps: [3000, 3500, 3500],
    goalEth: "0.0032",
  },
  {
    studentName: "Kavya Nair",
    title: "Nursing school, so I can come back home",
    story:
      "Our district hospital in Wayanad has one nurse for every 40 patients at night. I got a seat in the B.Sc Nursing programme in Bangalore and I've promised the hospital two years of service after I graduate.",
    institution: "St. John's College of Nursing",
    program: "B.Sc Nursing",
    location: "Wayanad, Kerala",
    milestones: [
      { title: "Admission and semester 1 fees", description: "Admission plus first semester tuition." },
      { title: "Clinical rotation kit", description: "Uniforms, instruments and the rotation fee." },
    ],
    bps: [7000, 3000],
    goalEth: "0.002",
  },
];

const receipt = (inst: string, name: string, item: string, amount: string, date: string, no: string): PdfLine[] => [
  { text: inst.toUpperCase(), size: 16, bold: true, gap: 40 },
  { text: "Office of Accounts  -  Fee Receipt", size: 10 },
  { text: `Receipt No: ${no}`, gap: 34 },
  { text: `Date: ${date}` },
  { text: `Student Name: ${name}` },
  { text: `Particulars: ${item}`, gap: 30 },
  { text: `Total Amount Paid: INR ${amount}`, bold: true },
  { text: "Mode: NEFT   Status: PAID", gap: 24 },
  { text: "This is a computer generated receipt and does not require a signature.", size: 8, gap: 60 },
];

/** Sample proofs a visitor can submit in the demo. One is deliberately suspicious. */
export const SAMPLE_DOCS: Record<string, { label: string; hint: string; pdf: () => Uint8Array }> = {
  "fee-receipt-iit-madras.pdf": {
    label: "IIT Madras fee receipt",
    hint: "Clean: matches Priya's institution and name",
    pdf: () => makePdf(receipt("Indian Institute of Technology Madras", "Priya Raman", "Semester tuition and exam fee (July 2026)", "1,12,500.00", "14/07/2026", "IITM/ACC/2026/48213")),
  },
  "hostel-receipt-nit-trichy.pdf": {
    label: "NIT Trichy hostel receipt",
    hint: "Clean: matches Arjun",
    pdf: () => makePdf(receipt("National Institute of Technology Tiruchirappalli", "Arjun Mehta", "Hostel and mess charges, academic year 2026-27", "68,400.00", "02/08/2026", "NITT/HST/26/9931")),
  },
  "marksheet-uoh.pdf": {
    label: "University of Hyderabad marksheet",
    hint: "Clean: Fatima's semester results",
    pdf: () =>
      makePdf([
        { text: "UNIVERSITY OF HYDERABAD", size: 16, bold: true, gap: 40 },
        { text: "Controller of Examinations  -  Statement of Marks", size: 10 },
        { text: "Name of the Student: Fatima Sheikh", gap: 34 },
        { text: "Programme: M.Sc Data Science   Semester: III" },
        { text: "Result date: 21 November 2026" },
        { text: "Machine Learning ........ A", gap: 30 },
        { text: "Statistical Inference ... A+" },
        { text: "Time Series Analysis .... B+" },
        { text: "SGPA: 8.9   Result: PASS", bold: true, gap: 26 },
      ]),
  },
  "suspicious-receipt.pdf": {
    label: "Suspicious receipt",
    hint: "Wrong institution, wrong name, future date",
    pdf: () => makePdf(receipt("Sunrise Coaching Centre", "R. Kumar", "Crash course package", "45,000.00", "03/03/2029", "SCC-0042")),
  },
};
