/**
 * Curated, source-linked GNDEC college-wide facts for Compass Brain.
 *
 * Adapted from the repository's existing curated college knowledge
 * (next/engine/college.js, read-only) and dated official GNDEC pages. Only
 * stable facts are bundled; time-sensitive details point to official pages
 * instead of being guessed or frozen into answers.
 */

export const COLLEGE_CHECKED_AT = "2026-11-24";

export const COLLEGE_SOURCES = Object.freeze({
  history: {
    id: "history",
    label: "Official GNDEC history page",
    url: "https://gndec.ac.in/?q=node%2F10"
  },
  contact: {
    id: "contact",
    label: "Official GNDEC Contact Us page",
    url: "https://www.gndec.ac.in/?q=node%2F53"
  },
  courses: {
    id: "courses",
    label: "Official GNDEC courses page",
    url: "https://gndec.ac.in/?q=courses"
  },
  ugcDisclosure: {
    id: "ugcDisclosure",
    label: "GNDEC UGC self-disclosure",
    url: "https://www.gndec.ac.in/sites/default/files/UGC%20Self%20Disclosure_1.pdf"
  },
  admissions: {
    id: "admissions",
    label: "Official GNDEC admissions page",
    url: "https://admission.gndec.ac.in/admission/"
  },
  noticeboard: {
    id: "noticeboard",
    label: "GNDEC ERP notice board",
    url: "https://erp.gndec.ac.in/notice"
  },
  academicPortal: {
    id: "academicPortal",
    label: "GNDEC academic portal",
    url: "https://academics.gndec.ac.in/"
  },
  hostelBrochure: {
    id: "hostelBrochure",
    label: "GNDEC Information Brochure 2024",
    url: "https://gndec.ac.in/sites/default/files/Information%20Brochure%202024.pdf"
  },
  facilitiesBrochure: {
    id: "facilitiesBrochure",
    label: "Official GNDEC information brochure (facilities)",
    url: "https://gndec.ac.in/sites/default/files/infobroch.pdf"
  }
});

export function buildCollege(nowIso) {
  return {
    generatedAt: nowIso,
    checkedAt: COLLEGE_CHECKED_AT,
    note: "College-wide facts are a dated snapshot of official GNDEC pages and brochures. Time-sensitive details (fees, current vacancies, opening hours, recruitment statistics, deadlines) are intentionally not frozen — Brain links official pages and published contacts instead.",
    sources: COLLEGE_SOURCES,
    identity: {
      name: "Guru Nanak Dev Engineering College (GNDEC)",
      shortName: "GNDEC",
      address: "Gill Park, Gill Road, Ludhiana 141006, Punjab, India",
      establishedYear: 1956,
      trust: "Nankana Sahib Education Trust",
      foundationStone: {
        date: "1956-04-08",
        dateText: "8 April 1956",
        laidBy: "Dr. Rajendra Prasad, India's first President"
      },
      mission: "Removal of Economic Backwardness through Technology",
      autonomousStatus: "UGC conferred Autonomous Status in 2012",
      affiliatingUniversity: "I.K. Gujral Punjab Technical University (as listed in GNDEC's public UGC self-disclosure)",
      website: "https://gndec.ac.in/"
    },
    contact: {
      name: "Guru Nanak Dev Engineering College",
      address: "Gill Park, Gill Road, Ludhiana 141006, Punjab, India",
      mainPhone: "0161 5064501",
      email: "principal@gndec.ac.in",
      phones: [
        { label: "Main / Principal office", value: "0161 5064501" },
        { label: "Academic / Admission", value: "0161 5064704" },
        { label: "Accounts", value: "0161 5064705" },
        { label: "Training and Placement Cell", value: "0161 5064511" },
        { label: "Central Library", value: "0161 5064597" },
        { label: "Central Library (second line)", value: "0161 5064598" }
      ],
      distances: [
        { from: "Ludhiana Railway Station", distance: "7 km" },
        { from: "Main Bus Stand", distance: "6 km" },
        { from: "Airport", distance: "15 km" }
      ]
    },
    programs: {
      btech: [
        { name: "Civil Engineering", intake: 120, years: 4 },
        { name: "Computer Science and Engineering", intake: 300, years: 4 },
        { name: "Electrical Engineering", intake: 120, years: 4 },
        { name: "Electronics and Communication Engineering", intake: 90, years: 4 },
        { name: "Information Technology", intake: 180, years: 4 },
        { name: "Mechanical Engineering", intake: 120, years: 4 },
        { name: "Robotics and Artificial Intelligence", intake: 30, years: 4 }
      ],
      mtech: [
        { name: "Computer Science and Engineering", intake: 12, years: 2, mode: "full time" },
        { name: "Environmental Science and Engineering", intake: 6, years: 2, mode: "full time" },
        { name: "Electronics and Communication Engineering", intake: 12, years: 2, mode: "full time" },
        { name: "Computer Science and Information Technology", intake: 12, years: 2, mode: "full time" },
        { name: "Power Engineering", intake: 12, years: 2, mode: "full time" },
        { name: "Production Engineering", intake: 12, years: 2, mode: "full time" },
        { name: "Structural Engineering", intake: 12, years: 2, mode: "full time" }
      ],
      other: [
        { name: "MBA", intake: 60, years: 2 },
        { name: "MCA", intake: 60, years: 2 },
        { name: "BBA", intake: 60, years: 3 },
        { name: "BCA", intake: 180, years: 3 },
        { name: "B.Com (Entrepreneurship)", intake: 60, years: 3 },
        { name: "B.Voc (Interior Design)", intake: 30, years: 3 },
        { name: "B.Arch (GNDEC School of Architecture)", intake: 40, years: 5 }
      ],
      source: "courses",
      snapshotNote: "Program names, durations and intakes are a snapshot of the official courses page checked " + COLLEGE_CHECKED_AT + "; verify the page for later changes."
    },
    facilities: {
      source: "facilitiesBrochure",
      sourceLabel: "GNDEC official facilities brochure (listed as the 2022 information brochure in the curated college knowledge)",
      datedNote: "The brochure listing is dated and is not live confirmation that each facility is open today.",
      items: [
        "Canteen in the Day Scholar Club",
        "Swimming pool",
        "Sports and gymnasium hall",
        "Gurdwara Sahib",
        "Bank",
        "Dispensary",
        "Post office",
        "Alumni Home",
        "Open Air Theater"
      ]
    },
    hostel: {
      source: "hostelBrochure",
      sourceYear: 2024,
      boysHostels: 3,
      girlsHostels: 1,
      availabilityNote: "Accommodation is subject to availability.",
      liveNote: "The bundled facts do not include current vacancy, mess-price or allotment data; check the official notice board or call the published office contacts."
    },
    library: {
      phones: ["0161 5064597", "0161 5064598"],
      note: "Current library opening hours are not published in the loaded official contact facts and official sources report hours differently; Brain never invents hours. Check the official contact page or the Locations view for the sourced detail."
    },
    guidance: {
      fees: {
        summary: "Compass does not guess college fees. The amount can depend on the program, admission category and session.",
        action: "Check the current official admission and fee information or call Accounts at 0161 5064705."
      },
      scholarships: {
        summary: "Scholarship rules, eligibility and deadlines change by scheme and session, so Compass does not guess them.",
        action: "Check current official GNDEC notices and the admission information page."
      },
      placements: {
        summary: "Current placement statistics are not bundled in Compass. Older brochure figures may be stale, so they are not presented as current.",
        action: "Contact the Training and Placement Cell at 0161 5064511 or check official GNDEC pages."
      },
      results: {
        summary: "Compass cannot access or guess a student's personal result, marksheet or grade card.",
        action: "Open the official academic portal for student academic records."
      },
      admitCard: {
        summary: "Admit-card and hall-ticket instructions are session-specific and Compass does not store personal admit cards.",
        action: "Check the official GNDEC notice board and academic portal for current instructions."
      },
      admissions: {
        summary: "Use the official GNDEC admissions page for current eligibility, counselling, quotas, deadlines and fees.",
        action: "For the Academic / Admission office, the official contact page lists 0161 5064704."
      }
    },
    blocks: {
      names: ["A Block", "F Block", "G Block", "S Block", "Workshops"],
      note: "Published timetables and room schedules reference these academic blocks along with the Central Library, Auditorium and department labs. Exact room/floor/block details come from the verified Locations dataset where published."
    }
  };
}
