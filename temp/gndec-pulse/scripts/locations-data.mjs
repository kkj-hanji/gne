/**
 * Verified, source-cited GNDEC campus location data.
 *
 * Every entry below is copied from an official GNDEC website or an official
 * GNDEC PDF that was checked read-only on 2026-12-24. Where an official source
 * does not publish a room, floor, block, route or coordinates, the entry says
 * so explicitly instead of estimating or borrowing directions from another app.
 */

const CHECKED_AT = "2026-12-24";

export const LOCATION_SOURCES = {
  contact: { label: "GNDEC Contact Us", url: "https://gndec.ac.in/?q=node/53" },
  campus: { label: "GNDEC Campus", url: "https://gndec.ac.in/?q=node/58" },
  facilities: { label: "GNDEC Facilities", url: "https://gndec.ac.in/?q=node/34" },
  hostels: { label: "GNDEC Hostels - Rules, Administration & Charges", url: "https://gndec.ac.in/hostel_rules.html" },
  prospectus: { label: "GNDEC Prospectus IB26", url: "https://gndec.ac.in/sites/default/files/IB26.pdf" },
  library: { label: "GNDEC Central Library", url: "https://library.gndec.ac.in/" },
  libraryFloors: { label: "GNDEC Central Library - Library Section (Floor Guide)", url: "https://library.gndec.ac.in/?q=node/33" },
  libraryLayout: { label: "GNDEC Central Library Layout Plan (PDF)", url: "https://library.gndec.ac.in/sites/default/files/layout.pdf" },
  archContact: { label: "GNDEC School of Architecture - Contact Us", url: "https://architecture.gndec.ac.in/website1/node/5" },
  appsc: { label: "Department of Applied Sciences", url: "https://appsc.gndec.ac.in/" },
  ece: { label: "Department of Electronics & Communication Engineering", url: "https://ece.gndec.ac.in/" },
  mba: { label: "Department of Business Administration", url: "https://mba.gndec.ac.in/" },
  mca: { label: "Department of Computer Applications", url: "https://mca.gndec.ac.in/" },
  it: { label: "Department of Information Technology", url: "https://it.gndec.ac.in/" },
  ee: { label: "Department of Electrical Engineering", url: "https://ee.gndec.ac.in/" },
  cse: { label: "Department of Computer Science & Engineering", url: "https://cse.gndec.ac.in/" },
  ce: { label: "Department of Civil Engineering", url: "https://ce.gndec.ac.in/" },
  me: { label: "Department of Mechanical & Production Engineering", url: "https://me.gndec.ac.in/" },
  itInfra: { label: "IT Department Infrastructure PDF", url: "https://it.gndec.ac.in/sites/default/files/infrastructure.pdf" },
  cseRooms: { label: "CSE Class Rooms Infrastructure 2025 PDF", url: "https://cse.gndec.ac.in/sites/default/files/Class%20Rooms%202025.pdf" },
  cseOffices: { label: "CSE Faculty Offices Infrastructure 2025 PDF", url: "https://cse.gndec.ac.in/sites/default/files/faculty%20office%202025.pdf" },
  eceInfra: { label: "ECE Infrastructure Details PDF", url: "https://ece.gndec.ac.in/sites/default/files/infrastructure%20details%281%29_0.pdf" },
  eeComp: { label: "EE Computational Facilities PDF", url: "https://ee.gndec.ac.in/sites/default/files/Computational%20facilties.pdf" },
  mbaFac: { label: "MBA Facilities PDF", url: "https://mba.gndec.ac.in/FACILITIES-deptt.pdf" },
  meLab: { label: "ME List of Laboratories & Class Rooms PDF", url: "https://me.gndec.ac.in/sites/default/files/List%20of%20Equipments.pdf" }
};

const ev = (key, quote = "") => {
  const s = LOCATION_SOURCES[key];
  return { source: key, label: s.label, url: s.url, quote };
};
const src = (key) => ({ source: key, label: LOCATION_SOURCES[key].label, url: LOCATION_SOURCES[key].url });
const phone = (label, value, key = "") => ({ type: "phone", label, value, source: key });
const email = (label, value, key = "") => ({ type: "email", label, value, source: key });
const link = (label, value, key = "") => ({ type: "url", label, value, source: key });

const MAP_LINKS = [
  {
    label: "Google Maps - GNDEC, Gill Park, Gill Road",
    url: "https://maps.google.com/maps?q=Gill%20park%2C%20Gill%20road%2C%20Ludhiana+(GNDEC)&z=15",
    source: "contact"
  },
  {
    label: "OpenStreetMap - GNDEC",
    url: "https://www.openstreetmap.org/?mlat=30.85961&mlon=75.86120#map=17/30.85961/75.86120",
    source: "contact"
  }
];

const college = {
  name: "Guru Nanak Dev Engineering College, Ludhiana",
  short: "GNDEC",
  website: "https://gndec.ac.in/",
  address: "Guru Nanak Dev Engineering College, Gill Park, Gill Road, Ludhiana 141006, Punjab (India)",
  shortAddress: "Gill Park, Gill Road, Ludhiana 141006, Punjab",
  phones: [
    { label: "College / Principal office (Contact Us page)", value: "0161 5064501", source: "contact" },
    { label: "Principal (IB26 prospectus p.7)", value: "0161-5064500", source: "prospectus" },
    { label: "Academic / Admission (Contact Us page)", value: "0161 5064704", source: "contact" }
  ],
  principalEmail: "principal@gndec.ac.in",
  email: "principal@gndec.ac.in",
  coordinates: [
    { label: "Google Maps marker embedded on GNDEC Contact Us page", lat: 30.860642179769513, lng: 75.86096048355104, source: "contact" },
    { label: "OpenStreetMap marker embedded on GNDEC Contact Us page", lat: 30.85961067435072, lng: 75.86119651794434, source: "contact" }
  ],
  mapLinks: MAP_LINKS,
  howToReach: {
    summary: "The campus is on the Ludhiana-Malerkotla state highway known as Gill Road, 7 km from the Railway Station, 6 km from the Main Bus Stand and 15 km from the Airport.",
    distances: [
      { from: "Railway Station", distance: "7 km" },
      { from: "Main Bus Stand", distance: "6 km" },
      { from: "Airport", distance: "15 km" },
      { from: "New Delhi", distance: "300 km" },
      { from: "Chandigarh", distance: "90 km" },
      { from: "Amritsar", distance: "150 km" }
    ],
    train: "Ludhiana is connected to New Delhi by rail; three daily Shatabdi trains take around 4 hours (GNDEC Contact Us page).",
    source: "contact"
  },
  branchContacts: [
    { label: "Academic / Admission", phone: "0161 5064704" },
    { label: "Testing and Consultancy", phone: "0161 5064709" },
    { label: "Account Branch", phone: "0161 5064705" },
    { label: "Examination Branch", phone: "0161 5064723, 24" },
    { label: "Training and Placement Cell", phone: "0161 5064511" },
    { label: "Central Library", phone: "0161 5064597, 98" },
    { label: "Mess office", phone: "0161 5064706" },
    { label: "Nankana Sahib Education Trust", phone: "0161 5064516" },
    { label: "Guru Nanak Dev Polytechnic College", phone: "0161 490654" },
    { label: "CDRT", phone: "0161 2490633" },
    { label: "Punjab and Sindh Bank, Gill Branch", phone: "0161 5068069, 70" },
    { label: "GNDEC School of Architecture", phone: "0161 5064801" },
    { label: "Civil Engineering", phone: "0161 5064537" },
    { label: "Mechanical and Production Engineering", phone: "0161 5064578" },
    { label: "Electrical Engineering", phone: "0161 5064560" },
    { label: "Electronics and Communication Engineering", phone: "0161 5064571" },
    { label: "Computer Science and Engineering", phone: "0161 5064551" },
    { label: "Information Technology", phone: "0161 5064549" },
    { label: "Applied Science", phone: "0161 5064531" },
    { label: "Business Administration", phone: "0161 5064593" },
    { label: "Computer Applications", phone: "0161 5061314" }
  ],
  evidence: [
    ev("contact", "Address: Guru Nanak Dev Engineering College, Gill Park, Gill Road, Ludhiana 141006, Punjab (India). How to Reach us: campus on Ludhiana-Malerkotla state highway known as Gill Road, 7 km from Railway Station, 6 km from Main Bus Stand, 15 km from Airport."),
    ev("prospectus", "Page 64: Gill Road, Ludhiana - 141006 (Punjab) India; principal@gndec.ac.in; Ph.: 0161-5064501, 5064704.")
  ],
  note: "Two official map markers are published on the Contact Us page (Google Maps and OpenStreetMap). They are listed separately, exactly as embedded, without averaging them into a single point."
};

const places = [
  {
    id: "admission-cell",
    name: "Admission Cell",
    aliases: ["admission cell", "admissions", "admission office", "admission enquiry", "admission"],
    category: "admission",
    status: "not-published",
    location: "",
    locationPublished: false,
    summary: "The official sources publish Admission Cell phone numbers, but no official room, floor or block for the Admission Cell was found.",
    facts: [
      { label: "Office / room / floor / block", value: "Not published in the official sources checked" },
      { label: "Admission Cell phones (IB26 p.7)", value: "89685-53073, 98159-03230, 98767-00810, 76965-21055, 99142-55011, 73472-00448" },
      { label: "Academic / Admission phone (Contact Us page)", value: "0161 5064704" }
    ],
    contacts: [
      phone("Admission Cell (IB26 prospectus p.7)", "89685-53073", "prospectus"),
      phone("Admission Cell (IB26 prospectus p.7)", "98159-03230", "prospectus"),
      phone("Admission Cell (IB26 prospectus p.7)", "98767-00810", "prospectus"),
      phone("Admission Cell (IB26 prospectus p.7)", "76965-21055", "prospectus"),
      phone("Admission Cell (IB26 prospectus p.7)", "99142-55011", "prospectus"),
      phone("Admission Cell (IB26 prospectus p.7)", "73472-00448", "prospectus"),
      phone("Academic / Admission (GNDEC Contact Us)", "0161 5064704", "contact"),
      email("Principal (GNDEC Contact Us)", "principal@gndec.ac.in", "contact")
    ],
    evidence: [
      ev("prospectus", "Page 7, ADMINISTRATION: ADMISSION CELL 89685-53073, 98159-03230, 98767-00810, 76965-21055, 99142-55011, 73472-00448."),
      ev("contact", "GNDEC Contact Us lists address, main phone and Academic/Admission phone but no Admission Cell room, floor or block.")
    ],
    note: "Pulse found no official published room, floor or block for the Admission Cell. The phone numbers and campus address are official; the exact desk location is not published, so no room or building is guessed. Call the published numbers, or use the official map links for the campus.",
    mapLinks: MAP_LINKS
  },
  {
    id: "admin-block",
    name: "Admin Block",
    aliases: ["admin block", "administration block", "administrative block", "admin building"],
    category: "block",
    status: "partial",
    location: "Admin Block, GNDEC campus. The official Applied Sciences page places that department on the First Floor, Admin Block; the block's full floor/room layout and coordinates are not published in the checked sources.",
    locationPublished: true,
    summary: "Official GNDEC department page places Applied Sciences on the First Floor of Admin Block; no other floors, rooms, nearby landmarks or coordinates are published in the checked sources.",
    facts: [
      { label: "Published floor listing", value: "Applied Sciences department — First Floor, Admin Block (official department page)" },
      { label: "Other published floors / rooms", value: "Not published in the checked official sources" },
      { label: "Turn-by-turn route / lifts / landmarks", value: "Not published in the checked official sources" }
    ],
    evidence: [
      ev("appsc", "Department of Applied Sciences, First Floor, Admin Block, Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab.")
    ],
    note: "Only the Applied Sciences listing on the First Floor is published in the checked sources; Pulse will not guess other rooms, entrances or nearby landmarks in Admin Block.",
    mapLinks: MAP_LINKS
  },
  {
    id: "electronics-block",
    name: "Electronics Block",
    aliases: ["electronics block", "electronics and communication block", "ece block", "ec block"],
    category: "block",
    status: "partial",
    location: "Electronics Block, GNDEC campus. The official ECE department page places the ECE office on the Ground Floor, Electronics Block; full floor/room layout and coordinates are not published in the checked sources.",
    locationPublished: true,
    summary: "Official ECE department page places the ECE office on the Ground Floor of Electronics Block; its infrastructure PDF lists class rooms/labs but does not print a floor/block for them.",
    facts: [
      { label: "Published floor listing", value: "Electronics & Communication Engineering department — Ground Floor, Electronics Block (official department page)" },
      { label: "ECE class rooms listed", value: "G-6, G-7, G-8, 106, F-107, F-108 (official ECE Infrastructure Details PDF; no floor/block printed for these rooms — see Rooms & labs)" },
      { label: "Other published floors / rooms", value: "Not published in the checked official sources" },
      { label: "Turn-by-turn route / lifts / landmarks", value: "Not published in the checked official sources" }
    ],
    evidence: [
      ev("ece", "Dr. Munish Rattan, Professor and Head, Electronics and Communication Engineering, Ground Floor, Electronics Block, Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab."),
      ev("eceInfra", "ECE Infrastructure Details PDF lists Class Room Nos. G6, G7, G8, 106, F107 and F108; no floor or block is printed for them.")
    ],
    note: "Only the Ground Floor ECE listing is published in the checked sources; Pulse will not assign floors/blocks to the ECE rooms or guess nearby landmarks.",
    mapLinks: MAP_LINKS
  },
  {
    id: "block-2",
    name: "Block-2",
    aliases: ["block-2", "block 2", "block2", "block two", "b2"],
    category: "block",
    status: "partial",
    location: "Block-2, GNDEC campus. Official IT Infrastructure PDF lists rooms/labs on the 2nd Floor, Block-2: Class Room S-201, Operating System Lab (OS Lab), Web Development Lab (WD Lab) and High Performance Computing Lab (HPC Lab). Other floors, full layout and coordinates are not published in the checked sources.",
    locationPublished: true,
    summary: "Official IT Infrastructure PDF publishes four 2nd-Floor spaces in Block-2; no full floor plan, coordinates or other floors are published in the checked sources.",
    facts: [
      { label: "Published rooms (2nd Floor, Block-2)", value: "Class Room S-201; Operating System Lab (OS Lab); Web Development Lab (WD Lab); High Performance Computing Lab (HPC Lab) — official IT Department Infrastructure PDF" },
      { label: "Department listings", value: "The official IT department page does not print its office floor/block; its infrastructure PDF lists rooms in Block-2 and Block-3 (no other block is named for those rooms)" },
      { label: "Other floors / rooms", value: "Not published in the checked official sources" },
      { label: "Turn-by-turn route / lifts / landmarks", value: "Not published in the checked official sources" }
    ],
    evidence: [
      ev("itInfra", "IT Department Infrastructure PDF: Class Room S-201, Operating System Lab (OS Lab), Web Development Lab (WD Lab) and High Performance Computing Lab (HPC Lab) are on the 2nd Floor, Block-2."),
      ev("it", "Department of Information Technology, Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab.")
    ],
    note: "Only the spaces printed in the official IT Infrastructure PDF are listed here; Pulse will not invent other Block-2 floors, entrances or landmarks.",
    mapLinks: MAP_LINKS
  },
  {
    id: "block-3",
    name: "Block-3",
    aliases: ["block-3", "block 3", "block3", "block three", "b3"],
    category: "block",
    status: "partial",
    location: "Block-3, GNDEC campus. Official pages/PDFs list MBA and MCA on the First Floor, IT class rooms/labs on Ground/1st/2nd Floors, and no full floor plan or coordinates are published in the checked sources.",
    locationPublished: true,
    summary: "Official pages/PDFs publish selected rooms and departments in Block-3 across Ground, First and Second Floors; no full layout, coordinates or complete room list is published.",
    facts: [
      { label: "Ground Floor, Block-3", value: "Class Room G-12, Class Room G-13, Hardware Lab (HW Lab) and Database Management System Lab (DBMS Lab) — official IT Department Infrastructure PDF" },
      { label: "First Floor, Block-3", value: "Business Administration (MBA) department, Computer Applications (MCA) department and Project Lab (PL Lab) — official department pages and IT Infrastructure PDF" },
      { label: "2nd Floor, Block-3", value: "Class Room S-213 and Class Room S-214 — official IT Department Infrastructure PDF" },
      { label: "Other rooms / floors", value: "Not all rooms/floors are published in the checked official sources; CSE rooms G-17/G-18 and S-215–S-219 have no printed block" },
      { label: "Turn-by-turn route / lifts / landmarks", value: "Not published in the checked official sources" }
    ],
    evidence: [
      ev("itInfra", "IT Department Infrastructure PDF: G-12/G-13 (Ground Floor, Block-3), Project Lab (PL Lab) (1st Floor, Block-3), Hardware Lab (HW Lab) and Database Management System Lab (DBMS Lab) (Ground Floor, Block-3), S-213/S-214 (2nd Floor, Block-3)."),
      ev("mba", "Dr. Amanjot Kaur Gill, Associate Professor & Head, Business Administration, First Floor, Block-3."),
      ev("mca", "Department of Computer Applications, First Floor, Block-3.")
    ],
    note: "Only the departments/rooms printed in the checked official sources are listed; Pulse will not guess other rooms, lifts, landmarks or the block's full layout.",
    mapLinks: MAP_LINKS
  },
  {
    id: "central-library",
    name: "Central Library",
    aliases: ["central library", "library", "gndec library", "opac", "reading room", "reference desk", "library entrance"],
    category: "library",
    status: "partial",
    location: "Central Library, GNDEC, Ludhiana-141006. OPAC facility is at the Reference Desk on the Ground Floor of the Library.",
    locationPublished: true,
    summary: "Official library contact, Ground Floor Reference Desk/OPAC location, floor-by-floor sections and the library's own layout plan (entrance, sections and stairs on both floors) are published; the library building/block and full opening hours need care because two official sources differ.",
    facts: [
      { label: "Address", value: "Librarian, Central Library, Guru Nanak Dev Engineering College, Ludhiana-141006" },
      { label: "Inside the library (Ground Floor)", value: "Library Entrance, Check Counter, Library Clerk / Circulation Counter / Membership, OPAC & Reprographic Section, Librarian's Office, Technical Section, General Section book stacks, Wi-Fi Reading Hall and Newspapers (official library layout plan); Consultancy Seminar Hall is also shown on the Ground Floor plan" },
      { label: "Inside the library (First Floor)", value: "Periodical Section (current journals & magazines), Reference Section (reference/text books & M.Tech theses), Book Bank Section, Reading Hall, E-Library Center, Library Store and Pantry (official library layout plan)" },
      { label: "Floor guide (library website)", value: "General Section on the Ground Floor of the old hall; Periodical Section on the First Floor of the general book section; Reference Section on the First Floor; bound periodicals are archived on the Ground, First and Second Floors (different publication years)" },
      { label: "Stairs (official library layout plan)", value: "Stair symbols are marked on both the Ground Floor and First Floor plans (legend: Stair); the plan does not show a lift, ramp or step-free route, and it does not rank a shortest stair route." },
      { label: "Nearby published landmark (library layout plan)", value: "A Park area is labelled on both sides of the Ground Floor entrance Corridor, and Consultancy Seminar Hall is on the Ground Floor plan; surrounding campus buildings/landmarks are not published." },
      { label: "Reference Desk / OPAC", value: "OPAC / Reference Desk on the Ground Floor; three air-conditioned reading rooms; main reading hall Wi-Fi enabled (IB26 p.15)" },
      { label: "Collection (IB26 p.15)", value: "97,507 books, 7,058 e-books, 24,714 online journals, 2,574 M.Tech theses; about 1,800 sq m working area" },
      { label: "Live library page hours", value: "Monday to Friday 07:30 AM to 06:00 PM; Circulation Monday to Friday 10:00 AM to 04:00 PM" },
      { label: "IB26 prospectus hours", value: "Monday to Friday 8:00 AM to 8:00 PM; Saturday 9:00 AM to 5:00 PM" }
    ],
    contacts: [
      phone("Central Library (GNDEC Contact Us)", "0161 5064597, 98", "contact"),
      email("Librarian", "librarian@gndec.ac.in", "library"),
      link("Library website", "https://library.gndec.ac.in/", "library"),
      link("Library floor guide", "https://library.gndec.ac.in/?q=node/33", "libraryFloors"),
      link("Library layout plan (PDF)", "https://library.gndec.ac.in/sites/default/files/layout.pdf", "libraryLayout")
    ],
    hours: [
      { label: "Opening hours (live library page)", value: "Monday to Friday 07:30 AM to 06:00 PM", source: "library" },
      { label: "Circulation hours (live library page)", value: "Monday to Friday 10:00 AM to 04:00 PM", source: "library" },
      { label: "Library hours (IB26 prospectus p.15)", value: "Monday to Friday 8:00 AM to 8:00 PM; Saturday 9:00 AM to 5:00 PM", source: "prospectus" }
    ],
    evidence: [
      ev("library", "On-line Public Access Catalogue facility is available at the Reference Desk on the Ground Floor of the Library. Opening Hours Monday to Friday 07:30 AM to 06:00 PM. Circulation Hours Monday to Friday 10:00 AM to 04:00 PM. CONTACT US: Librarian, Central Library, GNDEC, Ludhiana-141006, Phone 0161-5064597-98, librarian@gndec.ac.in."),
      ev("libraryFloors", "This section is ground floor of old hall of library... Periodical section is on first floor of general book section of library... Reference section is on fist floor on the roof of consultancy seminar hall... All journals published in 1959 and before are archived in the first floor of the Building. All other journals are located in the ground and the second floor of the Building."),
      ev("libraryLayout", "Central Library Layout Plan (official PDF): Ground Floor shows Park areas beside the entrance Corridor, Library Entrance, Check Counter, Property Rack, Circulation Counter/Membership, Library Clerk, OPAC/Reprographic Section, Librarian's Office, Technical Section, General Section book stacks, Reading Hall with Wi-Fi, Newspapers, Consultancy Seminar Hall and stair symbols; First Floor shows Periodical Section (Current Journals, Magazine), Reference Section (Text Reference Books, M.Tech Theses), Book Bank Section, Reading Hall, E-Library Center, Library Store, Pantry and stair symbols. Legend: green hatched Stair. No lift/ramp is marked."),
      ev("prospectus", "Page 15: Library Hours 8:00 am to 8:00 pm (Monday to Friday), 9:00 am to 5:00 pm (Saturday); three air-conditioned reading rooms; around 1800 sq m working area."),
      ev("contact", "Central Library: 0161 5064597,98.")
    ],
    levels: [
      {
        name: "Ground Floor",
        aliases: ["ground floor", "ground level", "ground"],
        areas: [
          { name: "Library Entrance", aliases: ["library entrance", "entrance"], note: "Shown opening from the Corridor between the two Park areas on the Ground Floor plan." },
          { name: "Check Counter", aliases: ["check counter"] },
          { name: "Circulation Counter / Membership", aliases: ["circulation counter", "membership", "membership counter", "library clerk"] },
          { name: "Librarian's Office", aliases: ["librarian office", "librarians office", "librarian's office"] },
          { name: "Technical Section", aliases: ["technical section"] },
          { name: "General Section & Book Stacks", aliases: ["general section", "book stacks", "book stack", "new arrival book rack"] },
          { name: "OPAC / Reprographic Section", aliases: ["opac", "online public access catalogue", "reprographic section", "reference desk", "opac section"] },
          { name: "Reading Hall with Wi-Fi & Newspapers", aliases: ["reading hall", "wifi reading hall", "wi-fi reading hall", "newspaper", "newspapers", "reading tables"] },
          { name: "Property Rack", aliases: ["property rack"] },
          { name: "Consultancy Seminar Hall", aliases: ["consultancy seminar hall"] }
        ]
      },
      {
        name: "First Floor",
        aliases: ["first floor", "1st floor", "upper floor", "ff"],
        areas: [
          { name: "Periodical Section (Current Journals & Magazines)", aliases: ["periodical section", "current journals", "magazine", "magazines", "periodicals"] },
          { name: "Reference Section", aliases: ["reference section", "reference books", "text reference books", "m.tech theses", "mtech theses"] },
          { name: "Book Bank Section", aliases: ["book bank section", "book bank"] },
          { name: "Reading Hall", aliases: ["reading hall", "reading section", "reading tables"] },
          { name: "E-Library Center", aliases: ["e-library center", "e-library", "e library", "elibrary"] },
          { name: "Library Store", aliases: ["library store"] },
          { name: "Pantry", aliases: ["pantry"] }
        ]
      }
    ],
    stairs: {
      presentOn: ["Ground Floor", "First Floor"],
      value: "Stair symbols are marked on both the Ground Floor and First Floor plans (legend: Stair). The plan does not mark a lift, ramp or step-free route, and it does not publish step counts or a shortest-stair ranking.",
      evidence: "Central Library Layout Plan (official PDF): green hatched Stair legend and stair symbols on Ground Floor and First Floor; no lift/ramp symbol is shown."
    },
    note: "The live library page and the IB26 prospectus publish different opening hours; both are shown with their sources instead of being merged. The library building/block number is not printed in the checked sources, and the official layout plan covers Ground and First Floor sections while the library website also mentions a second floor for older bound periodicals. The Ground Floor Reference Desk/OPAC location, sections and stairs come from the official library pages/plan; no lift, ramp, step-free route or turn-by-turn directions are published."
  },
  {
    id: "hostel-1",
    name: "Hostel No. 1 (Boys)",
    aliases: ["hostel 1", "hostel 01", "hostel no 1", "hostel no. 1", "boys hostel 1", "hostel one"],
    category: "hostel",
    status: "partial",
    location: "GNDEC campus - Hostel No. 1 (Boys). Exact building coordinates/block are not published in the official sources checked.",
    locationPublished: false,
    summary: "Hostel No. 1 is a boys hostel listed by GNDEC; wardens, caretaker phone and amenities are published, but not its exact on-campus coordinates or block.",
    facts: [
      { label: "Type", value: "Boys hostel" },
      { label: "Warden", value: "Dr. Satinderpal Singh - 82890-33132 (IB26 p.57)" },
      { label: "Caretaker", value: "Mr. Iqbal Singh - 88375-48016 (IB26 p.57)" }
    ],
    contacts: [
      phone("Warden, Hostel No. 1 (IB26 p.57)", "82890-33132", "prospectus"),
      phone("Caretaker, Hostel No. 1 (IB26 p.57)", "88375-48016", "prospectus")
    ],
    evidence: [
      ev("prospectus", "Page 57: Hostel No. 1: Boys; Dr. Satinderpal Singh, Warden Hostel No.1, 82890-33132; Mr. Iqbal Singh, Care taker Hostel No.1, 88375-48016."),
      ev("hostels", "Hostel 01 Boys; warden in every hostel; college has four hostels - three for boys and one for girls.")
    ],
    note: "The exact on-campus building/block or coordinates of Hostel No. 1 are not published in the checked official sources."
  },
  {
    id: "hostel-2",
    name: "Hostel No. 2 (Boys)",
    aliases: ["hostel 2", "hostel 02", "hostel no 2", "hostel no. 2", "boys hostel 2", "hostel two"],
    category: "hostel",
    status: "partial",
    location: "GNDEC campus - Hostel No. 2 (Boys). Exact building coordinates/block are not published in the official sources checked.",
    locationPublished: false,
    summary: "Hostel No. 2 is a boys hostel listed by GNDEC; warden, caretaker phone and amenities are published, but not its exact on-campus coordinates or block.",
    facts: [
      { label: "Type", value: "Boys hostel" },
      { label: "Warden", value: "Er. Kuldeepak Singh - 95011-80009 (IB26 p.57)" },
      { label: "Caretaker", value: "Mr. Bikramjit Singh - 70097-42137 (IB26 p.57)" }
    ],
    contacts: [
      phone("Warden, Hostel No. 2 (IB26 p.57)", "95011-80009", "prospectus"),
      phone("Caretaker, Hostel No. 2 (IB26 p.57)", "70097-42137", "prospectus")
    ],
    evidence: [
      ev("prospectus", "Page 57: Hostel No. 2: Boys; Er. Kuldeepak Singh, Warden Hostel No.2, 95011-80009; Mr. Bikramjit Singh, Care taker Hostel No.2, 70097-42137."),
      ev("hostels", "Hostel 02 Boys.")
    ],
    note: "The exact on-campus building/block or coordinates of Hostel No. 2 are not published in the checked official sources."
  },
  {
    id: "hostel-4",
    name: "Hostel No. 4 (Girls)",
    aliases: ["hostel 4", "hostel 04", "hostel no 4", "hostel no. 4", "girls hostel", "hostel four"],
    category: "hostel",
    status: "partial",
    location: "GNDEC campus - Hostel No. 4 (Girls). Exact building coordinates/block are not published in the official sources checked.",
    locationPublished: false,
    summary: "Hostel No. 4 is the girls hostel listed by GNDEC, with a centralized computer facility; wardens, caretakers and club attendant contacts are published, but not its exact on-campus coordinates or block.",
    facts: [
      { label: "Type", value: "Girls hostel (with centralized computer facility)" },
      { label: "Wardens", value: "Dr. Chahat Jain - 78370-05620; Dr. Rajvir Kaur - 88723-00538 (IB26 p.57)" },
      { label: "Caretaker", value: "Ms. Sukhwinder Kaur - 94646-28144 (IB26 p.57)" },
      { label: "Club Attendant", value: "Ms. Baljinder Kaur - 80547-80669 (IB26 p.57)" }
    ],
    contacts: [
      phone("Warden, Hostel No. 4 (IB26 p.57)", "78370-05620", "prospectus"),
      phone("Warden, Hostel No. 4 (IB26 p.57)", "88723-00538", "prospectus"),
      phone("Caretaker, Hostel No. 4 (IB26 p.57)", "94646-28144", "prospectus"),
      phone("Club Attendant, Hostel No. 4 (IB26 p.57)", "80547-80669", "prospectus")
    ],
    evidence: [
      ev("prospectus", "Page 57: Hostel No. 4: Girls; Dr. Chahat Jain, Warden Hostel No. 4, 78370-05620; Dr. Rajvir Kaur, Warden Hostel No.4, 88723-00538; Ms. Sukhwinder Kaur, Care taker Hostel No.4, 94646-28144; Ms. Baljinder Kaur, Club Attendant Hostel No. 4, 80547-80669. Centralized Computer facility in the girls hostel."),
      ev("hostels", "Hostel 04 Girls; Centralized computer facility.")
    ],
    note: "The exact on-campus building/block or coordinates of Hostel No. 4 are not published in the checked official sources."
  },
  {
    id: "hostel-5",
    name: "Hostel No. 5 (Boys, Tower 1 & Tower 2)",
    aliases: ["hostel 5", "hostel 05", "hostel no 5", "hostel no. 5", "boys hostel 5", "hostel five", "hostel tower"],
    category: "hostel",
    status: "partial",
    location: "GNDEC campus - Hostel No. 5 (Boys, Tower 1 & Tower 2). Exact building coordinates/block are not published in the official sources checked.",
    locationPublished: false,
    summary: "Hostel No. 5 (Tower 1 & Tower 2) is a boys hostel; the official hostels page also lists Hostel 05 Boys for first-year students. Warden and caretaker contacts are published, but not exact coordinates.",
    facts: [
      { label: "Type", value: "Boys hostel (Tower 1 & Tower 2); official hostels page lists Hostel 05 Boys for first year students" },
      { label: "Warden", value: "Er. Karanbir Singh - 88727-13231 (IB26 p.57)" },
      { label: "Caretaker", value: "Mr. Gurdev Singh - 99143-61995 (IB26 p.57)" }
    ],
    contacts: [
      phone("Warden, Hostel No. 5 (IB26 p.57)", "88727-13231", "prospectus"),
      phone("Caretaker, Hostel No. 5 (IB26 p.57)", "99143-61995", "prospectus")
    ],
    evidence: [
      ev("prospectus", "Page 57: Hostel No. 5 (Tower 1 & Tower 2): Boys; Er. Karanbir Singh, Warden Hostel No.5, 88727-13231; Mr. Gurdev Singh, Care taker Hostel No.5, 99143-61995."),
      ev("hostels", "Hostel 05 Boys - For first year students.")
    ],
    note: "The exact on-campus building/block or coordinates of Hostel No. 5 are not published in the checked official sources."
  },
  {
    id: "central-workshop",
    name: "Central Workshop",
    aliases: ["central workshop", "workshop", "workshops", "machine shop", "fitting shop", "foundry", "welding shop", "carpentry", "black smithy", "blacksmithy", "sheet metal", "experiential learning center"],
    category: "academic",
    status: "partial",
    location: "Central Workshop, GNDEC campus. Exact building/coordinates are not published in the checked official sources.",
    locationPublished: false,
    summary: "The Central Workshop runs nine training shops including Machine, Fitting, Electric, Carpentry & Pattern, Foundry, Blacksmithy, Welding, Sheet Metal & Plumbing and an Experiential Learning Center.",
    facts: [
      { label: "Head of Department", value: "Dr. Satjot Singh Dhillon (IB26 p.55)" },
      { label: "Workshop phone (IB26 p.7)", value: "0161-5064588, 92920-00089" },
      { label: "Shops (IB26 p.56)", value: "Machine Shop; Fitting Shop; Electric Shop; Carpentry & Pattern making shop; Foundry Shop; Black smithy Shop; Welding Shop; Sheet Metal and Plumbing Shop; Experiential Learning Center" }
    ],
    contacts: [
      phone("Workshops office (IB26 p.7)", "0161-5064588", "prospectus"),
      phone("Workshops office (IB26 p.7)", "92920-00089", "prospectus")
    ],
    evidence: [
      ev("prospectus", "Pages 55-56: CENTRAL WORKSHOP, Head of Department Dr. Satjot Singh Dhillon; facilities for practical training in Machine Shop, Fitting Shop, Electric Shop, Carpentry & Pattern making shop, Foundry Shop, Black smithy Shop, Welding Shop, Sheet Metal and Plumbing Shop, Experiential Learning Center."),
      ev("prospectus", "Page 7: Dr. Satjot Singh Dhillon, Workshops, 0161-5064588, 92920-00089.")
    ],
    note: "The checked official sources do not publish the workshop's exact building, floor or coordinates."
  },
  {
    id: "sports-complex",
    name: "Sports Complex & Gymnasium",
    aliases: ["sports complex", "sports office", "gymnasium", "gym", "billiard room", "table tennis hall", "shooting range", "sports department"],
    category: "sports",
    status: "partial",
    location: "GNDEC campus - Sports complex comprises the sports office and guest rooms, boys and girls gymnasiums, billiard room, table tennis hall and 10 m shooting range. Exact coordinates/building are not published.",
    locationPublished: false,
    summary: "The official prospectus describes the campus sports complex: sports office and three guest rooms, boys and girls gymnasiums, a billiard room, a table tennis hall and a 10 m shooting range.",
    facts: [
      { label: "Complex facilities (IB26 p.8)", value: "Sports office and Guest rooms (03); Gymnasium (boys-01 and girls-01); Billiard room with one table; Table Tennis Hall with two tables; 10 Meter Shooting range" }
    ],
    contacts: [],
    evidence: [
      ev("prospectus", "Page 8: Sports complex comprises of: a) Sports office and Guest rooms (03) b) Gymnasium (boys-01 and girls-01) c) Billiard room with one table d) Table Tennis Hall With Two Table e) 10 Meter Shooting range."),
      ev("facilities", "Facilities pages list Sports.")
    ],
    note: "The sports complex is described by facility, not by published block or coordinates."
  },
  {
    id: "sports-stadium",
    name: "Sports Stadium & Grounds",
    aliases: ["sports stadium", "stadium", "athletic track", "cricket pitch", "cricket pitches", "volleyball court", "football ground", "hockey ground", "lawn tennis", "basketball court"],
    category: "sports",
    status: "partial",
    location: "GNDEC campus - stadium and outdoor grounds. Exact coordinates are not published.",
    locationPublished: false,
    summary: "Campus sports grounds include a 400 m grassy athletic track, two flood-lit volleyball courts, cricket pitches, football and hockey grounds, two lawn tennis courts and two flood-lit basketball courts.",
    facts: [
      { label: "Stadium (IB26 p.8)", value: "400 m grassy athletic track (01); Volleyball courts with flood lights (02); Cricket pitches (02 Clay & 02 concrete) (01)" },
      { label: "Other grounds (IB26 p.8)", value: "Football ground (01); Hockey ground (01); Lawn tennis courts (02); Basketball courts with flood lights (02)" }
    ],
    contacts: [],
    evidence: [
      ev("prospectus", "Page 8: Sports stadium having 400m grassy athletic track (01), Volleyball courts with flood lights (02), Cricket pitches (02 Clay & 02 concrete) (01); Swimming pool (25x12m with 6 lanes); Football ground (01); Hockey ground (01); Lawn tennis courts (02); Basketball courts with flood lights (02).")
    ],
    note: "Grounds are listed as campus sports facilities; exact coordinates/boundaries are not published."
  },
  {
    id: "swimming-pool",
    name: "Swimming Pool",
    aliases: ["swimming pool", "pool", "swimming"],
    category: "sports",
    status: "partial",
    location: "GNDEC campus - Swimming Pool. Exact coordinates/building are not published.",
    locationPublished: false,
    summary: "The official prospectus lists a swimming pool on campus measuring 25 x 12 m with 6 lanes.",
    facts: [{ label: "Pool (IB26 p.8)", value: "25 x 12 m with 6 lanes" }],
    contacts: [],
    evidence: [ev("prospectus", "Page 8: Swimming pool (25x12m with 6 lanes).")],
    note: "Exact coordinates/building and timings are not published in the checked official sources."
  },
  {
    id: "auditorium",
    name: "College Auditorium",
    aliases: ["auditorium", "ac auditorium", "college auditorium"],
    category: "facility",
    status: "partial",
    location: "GNDEC campus - air-conditioned auditorium. Exact building/coordinates are not published.",
    locationPublished: false,
    summary: "The college has an air-conditioned auditorium with 700 seats, a cinema screen, projector and Dolby sound system.",
    facts: [{ label: "Capacity / facilities (IB26 p.10)", value: "700 seats; cinema screen, projector, Dolby sound system; air-conditioned" }],
    contacts: [],
    evidence: [ev("prospectus", "Page 10: The college boasts an air-conditioned auditorium with a seating capacity of 700, complete with a cinema screen, projector, and state-of-the-art Dolby sound system.")],
    note: "Exact building/floor/coordinates are not published in the checked official sources."
  },
  {
    id: "seminar-halls",
    name: "Seminar Halls",
    aliases: ["seminar hall", "seminar halls", "w/s seminar hall", "seminar hall ba"],
    category: "facility",
    status: "partial",
    location: "GNDEC campus - six air-conditioned seminar halls. Exact building/floor/room numbers are not published in the checked sources.",
    locationPublished: false,
    summary: "The college has six air-conditioned seminar halls, each accommodating up to 100 people, used for expert lectures, seminars and conferences.",
    facts: [
      { label: "Seminar halls (IB26 p.10)", value: "Six air-conditioned seminar halls, each up to 100 people" },
      { label: "Timetable room labels", value: "The official room timetable also uses SEMINAR HALL BA and W/S SEMINAR HALL; the checked official sources do not map those labels to a block/floor." }
    ],
    contacts: [],
    evidence: [ev("prospectus", "Page 10: The college features six air-conditioned seminar halls, each accommodating up to 100 individuals.")],
    note: "No official block/floor mapping for seminar halls is published in the checked sources."
  },
  {
    id: "open-air-theater",
    name: "Open Air Theater",
    aliases: ["open air theater", "open air theatre", "open air theatre", "oat", "open air"],
    category: "facility",
    status: "partial",
    location: "GNDEC campus - Open Air Theater. Exact coordinates are not published.",
    locationPublished: false,
    summary: "The college has an Open Air Theater with a seating capacity of 5,000.",
    facts: [{ label: "Capacity (IB26 p.10)", value: "5,000 seats" }],
    contacts: [],
    evidence: [
      ev("prospectus", "Page 10: The college has an open Air Theater with seating capacity of 5000."),
      ev("campus", "Campus facilities list includes Open Air Theatre.")
    ],
    note: "Exact coordinates are not published in the checked official sources."
  },
  {
    id: "bank-post-office-atm",
    name: "Bank, Post Office & ATMs",
    aliases: ["bank", "post office", "atm", "atms", "punjab and sindh bank", "punjab & sindh bank"],
    category: "facility",
    status: "partial",
    location: "GNDEC campus - bank, post office and ATMs are listed on campus. Exact on-campus positions are not published.",
    locationPublished: false,
    summary: "GNDEC lists a bank, post office and ATMs on campus. The Contact Us page lists Punjab and Sindh Bank, Gill Branch with phone numbers.",
    facts: [
      { label: "On campus (IB26 p.10)", value: "The college has a bank, post office and ATMs in its campus." },
      { label: "Bank branch contact (Contact Us page)", value: "Punjab and Sindh Bank, Gill Branch: 0161 5068069, 70" }
    ],
    contacts: [phone("Punjab and Sindh Bank, Gill Branch", "0161 5068069, 70", "contact")],
    evidence: [
      ev("prospectus", "Page 10: The college has a bank, post office and ATMs in its campus."),
      ev("contact", "Punjab and Sindh Bank, Gill Branch: 0161 5068069,70.")
    ],
    note: "Which building or block houses the bank, post office or ATMs is not published in the checked official sources."
  },
  {
    id: "dispensary",
    name: "Dispensary",
    aliases: ["dispensary", "medical room", "medical", "doctor", "pharmacist"],
    category: "facility",
    status: "partial",
    location: "GNDEC campus - dispensary. Exact building/coordinates are not published.",
    locationPublished: false,
    summary: "A dispensary on campus serves students, faculty and staff with a qualified doctor and pharmacist, and the college has hospital MOUs for emergencies.",
    facts: [
      { label: "Staffing (IB26 p.11)", value: "Qualified doctor and pharmacist" },
      { label: "Hospital MOUs (IB26 p.11)", value: "DMCH, Pahwa Hospital, Apollo Hospital, Fortis Hospital, GTB Hospital" }
    ],
    contacts: [],
    evidence: [ev("prospectus", "Page 11: A dispensary is available on campus... A qualified doctor and a pharmacist is employed... MOUs with DMCH, Pahwa Hospital, Apollo Hospital, Fortis Hospital, and GTB Hospital.")],
    note: "Exact location, opening hours and direct phone number are not published in the checked official sources."
  },
  {
    id: "central-computer-centre",
    name: "Central Computer Centre",
    aliases: ["central computer centre", "central computer center", "computer centre", "computer center", "computer center gndec", "ccc"],
    category: "facility",
    status: "partial",
    location: "GNDEC campus - Central Computer Centre. Exact building/floor/coordinates are not published.",
    locationPublished: false,
    summary: "The Central Computer Centre provides campus computing, networking and IT services, with a 1 Gbps leased line, fibre-optic campus network, Wi-Fi and GPU-enabled computing facilities.",
    facts: [
      { label: "Services (IB26 p.11)", value: "Computing, networking and IT services; 1 Gbps leased line with redundancy; fibre-optic campus network and Wi-Fi; Moodle LMS; GPU-enabled computing facilities" }
    ],
    contacts: [],
    evidence: [ev("prospectus", "Page 11: The Central Computer Centre at Guru Nanak Dev Engineering College provides comprehensive computing, networking, and IT services... dedicated 1 Gbps leased line... GPU-enabled computing facilities.")],
    note: "Exact building/floor/coordinates and a direct phone number are not published in the checked official sources."
  },
  {
    id: "training-placement-cell",
    name: "Training & Placement Cell (T&P)",
    aliases: ["training and placement cell", "training & placement cell", "training and placement", "t&p cell", "t&p", "tnp cell", "tnp", "placement cell", "placement"],
    category: "facility",
    status: "partial",
    location: "GNDEC campus - Training & Placement Cell. Exact building/floor/coordinates are not published.",
    locationPublished: false,
    summary: "The T&P Cell has testing halls, a consultancy hall, a conference room for pre-placement talks and video-conferencing facilities; the Contact Us page lists its phone.",
    facts: [
      { label: "Facilities (IB26 p.12)", value: "Testing halls, Consultancy Hall, Conference room for pre-placement talks/presentations, video conference facility" },
      { label: "Phone (GNDEC Contact Us)", value: "0161 5064511" }
    ],
    contacts: [phone("Training and Placement Cell (GNDEC Contact Us)", "0161 5064511", "contact")],
    evidence: [
      ev("prospectus", "Page 12: The cell is complete in terms of infrastructure having Testing halls, Consultancy Hall, Conference room for pre Placement Talk, Presentations etc. The cell also has video conference facility."),
      ev("contact", "Training and Placement Cell: 0161 5064511.")
    ],
    note: "Exact building/floor/coordinates are not published in the checked official sources."
  },
  {
    id: "alumni-home",
    name: "GENCO Alumni Home",
    aliases: ["alumni home", "genco alumni home", "genco", "alumni house"],
    category: "facility",
    status: "partial",
    location: "GNDEC campus - GENCO Alumni Home building. Exact coordinates are not published.",
    locationPublished: false,
    summary: "The GENCO Alumni Home is a building with well-appointed rooms and a Conference Hall, used for the annual GENCO Alumni Meet.",
    facts: [{ label: "Building (IB26 p.9)", value: "Rooms equipped with modern amenities, including a Conference Hall" }],
    contacts: [],
    evidence: [ev("prospectus", "Page 9: The GENCO Alumni Home stands as a testament... offering a splendid building with well-appointed rooms equipped with modern amenities, including a Conference Hall.")],
    note: "Exact coordinates are not published in the checked official sources."
  },
  {
    id: "gurdwara-sahib",
    name: "Gurdwara Sahib",
    aliases: ["gurdwara", "gurdwara sahib", "gurduwara", "gurduwara sahib", "gurudwara"],
    category: "facility",
    status: "not-published",
    location: "",
    locationPublished: false,
    summary: "GNDEC lists a Gurdwara Sahib among its campus facilities, but no official room, block or coordinates were found.",
    facts: [{ label: "Campus facility", value: "Gurdwara Sahib is listed among campus buildings/facilities" }],
    contacts: [],
    evidence: [
      ev("prospectus", "Page 5: facilities include ... Gurdwara Sahib ..."),
      ev("campus", "Campus page lists Gurduwara Sahib among campus buildings.")
    ],
    note: "The checked official sources list Gurdwara Sahib as a campus facility but do not publish its exact location or coordinates."
  },
  {
    id: "canteen",
    name: "Canteen",
    aliases: ["canteen", "cafeteria", "mess", "mess office"],
    category: "facility",
    status: "not-published",
    location: "",
    locationPublished: false,
    summary: "A canteen is listed among GNDEC campus facilities; the Contact Us page also lists a Mess office phone. No exact canteen building/block is published.",
    facts: [
      { label: "Campus facility", value: "Canteen listed among campus facilities (IB26 p.5)" },
      { label: "Mess office phone (GNDEC Contact Us)", value: "0161 5064706" }
    ],
    contacts: [phone("Mess office (GNDEC Contact Us)", "0161 5064706", "contact")],
    evidence: [
      ev("prospectus", "Page 5: state-of-the-art facilities including College Hostels, Canteen, Swimming Pool, Sports & Gymnasium Hall, Shooting Range, Gurdwara Sahib, Bank, Dispensary, Post Office, Alumni Home, and an Open Air Theater."),
      ev("contact", "Mess office: 0161 5064706.")
    ],
    note: "The checked official sources do not publish the canteen's exact building, floor or coordinates."
  },
  {
    id: "step",
    name: "Science & Technology Entrepreneurs' Park (STEP)",
    aliases: ["step", "step-gndec", "step gndec", "entrepreneurs park", "science and technology entrepreneurs park", "incubator", "incubation"],
    category: "facility",
    status: "partial",
    location: "GNDEC campus - STEP. Exact building/coordinates are not published in the checked official sources.",
    locationPublished: false,
    summary: "STEP-GNDEC is a technical business incubator with nursery sheds, software cabins, co-working space, fabrication lab support and incubation programmes.",
    facts: [
      { label: "Facilities (IB26 p.61)", value: "Nursery sheds with electricity connection; cabins for software development; co-working space; Wi-Fi enabled campus; fabrication lab support; prototype development; 24x7 security" },
      { label: "Contact (IB26 p.61)", value: "+91-78371-00954, +91-78371-00924; step.gne@gmail.com; www.stepgndec.com" }
    ],
    contacts: [
      phone("STEP (IB26 p.61)", "+91-78371-00954", "prospectus"),
      phone("STEP (IB26 p.61)", "+91-78371-00924", "prospectus"),
      email("STEP (IB26 p.61)", "step.gne@gmail.com", "prospectus"),
      link("STEP website", "https://www.stepgndec.com/", "prospectus")
    ],
    evidence: [ev("prospectus", "Page 61: STEP-GNDEC ... Nursery sheds with electricity connection, Cabins for software development, Co-working space, Wi-Fi enabled campus, Fabrication lab support... Ph.: +91-78371-00954, +91-7837100924, E-mail: step.gne@gmail.com, Web: www.stepgndec.com")],
    note: "Exact building/coordinates are not published in the checked official sources."
  },
  {
    id: "academic-section",
    name: "Academic Section",
    aliases: ["academic section", "academic office", "academics office", "deputy registrar", "assistant registrar"],
    category: "administration",
    status: "not-published",
    location: "",
    locationPublished: false,
    summary: "The prospectus publishes Academic Section officials and phone numbers, and the Contact Us page lists an Academic/Admission phone, but no official room, floor or block was found.",
    facts: [
      { label: "Academic Section contacts (IB26 p.7)", value: "Er. Harmeet Singh Gill, Deputy Registrar - 0161-5064756, 95010-95000; Dr. Daljit Singh, Assistant Registrar - 0161-5064756, 98555-78987; Dr. Navneet Kaur, Assistant Registrar - 0161-5064549, 98142-29753" },
      { label: "Academic / Admission (Contact Us)", value: "0161 5064704" }
    ],
    contacts: [
      phone("Academic Section (IB26 p.7)", "0161-5064756", "prospectus"),
      phone("Academic Section (IB26 p.7)", "95010-95000", "prospectus"),
      phone("Academic Section (IB26 p.7)", "98555-78987", "prospectus"),
      phone("Academic Section (IB26 p.7)", "98142-29753", "prospectus"),
      phone("Academic / Admission (GNDEC Contact Us)", "0161 5064704", "contact")
    ],
    evidence: [
      ev("prospectus", "Page 7, ACADEMIC SECTION: Er. Harmeet Singh Gill Deputy Registrar 0161-5064756, 95010-95000; Dr. Daljit Singh Assistant Registrar 0161-5064756, 98555-78987; Dr. Navneet Kaur Assistant Registrar 0161-5064549, 98142-29753."),
      ev("contact", "Academic/Admission: 0161 5064704.")
    ],
    note: "The checked official sources publish Academic Section contacts but not its room, floor or block."
  },
  {
    id: "examination-branch",
    name: "Examination Branch",
    aliases: ["examination branch", "exam branch", "controller of examination", "controller of examinations", "coe office", "exam office"],
    category: "administration",
    status: "not-published",
    location: "",
    locationPublished: false,
    summary: "Official sources publish Examination Branch phone numbers and the Controller of Examinations, but no office room, floor or block was found.",
    facts: [
      { label: "Examination Branch (GNDEC Contact Us)", value: "0161 5064723, 24" },
      { label: "Controller of Examinations (IB26 p.7)", value: "Dr. Jasmaninder Singh Grewal - 0161-5064724, 98153-23023" },
      { label: "Deputy Controller (IB26 p.7)", value: "Dr. Randhir Singh - 0161-2502700, 98761-91987" }
    ],
    contacts: [
      phone("Examination Branch (GNDEC Contact Us)", "0161 5064723, 24", "contact"),
      phone("Controller of Examinations (IB26 p.7)", "0161-5064724", "prospectus"),
      phone("Controller of Examinations (IB26 p.7)", "98153-23023", "prospectus")
    ],
    evidence: [
      ev("contact", "Examination Branch: 0161 5064723,24."),
      ev("prospectus", "Page 7, EXAMINATION BRANCH: Dr. Jasmaninder Singh Grewal Controller of Examinations 0161-5064724, 98153-23023.")
    ],
    note: "The checked official sources publish Examination Branch contacts but not its office room, floor or block."
  }
];

const departments = [
  {
    id: "applied",
    name: "Applied Sciences",
    short: "AS",
    status: "published",
    address: "First Floor, Admin Block, Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab",
    floor: "First Floor",
    block: "Admin Block",
    contacts: [
      phone("Department phone", "0161-5064531", "appsc"),
      email("Department email", "applied@gndec.ac.in", "appsc")
    ],
    evidence: [ev("appsc", "Department of Applied Sciences, First Floor, Admin Block, Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab. email: applied@gndec.ac.in, Phone: 0161-5064531.")],
    website: "https://appsc.gndec.ac.in/"
  },
  {
    id: "ece",
    name: "Electronics & Communication Engineering",
    short: "ECE",
    status: "published",
    address: "Ground Floor, Electronics Block, Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab",
    floor: "Ground Floor",
    block: "Electronics Block",
    contacts: [
      phone("ECE office (GNDEC Contact Us)", "0161 5064571", "contact"),
      phone("ECE office (IB26 p.7)", "0161-5064570", "prospectus"),
      email("HoD email", "rattanmunish@gndec.ac.in", "ece")
    ],
    evidence: [
      ev("ece", "Dr. Munish Rattan, Professor and Head, Electronics and Communication Engineering, Ground Floor, Electronics Block, Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab. Email: rattanmunish@gndec.ac.in."),
      ev("contact", "Electronics and Communication Engineering: 0161 5064571.")
    ],
    website: "https://ece.gndec.ac.in/"
  },
  {
    id: "mba",
    name: "Business Administration",
    short: "MBA",
    status: "published",
    address: "First Floor, Block-3, Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab",
    floor: "First Floor",
    block: "Block-3",
    contacts: [
      phone("Department phone (GNDEC Contact Us)", "0161 5064593", "contact"),
      email("Department email", "mba@gndec.ac.in", "mba")
    ],
    evidence: [
      ev("mba", "Dr. Amanjot Kaur Gill, Associate Professor & Head, Business Administration, First Floor, Block-3, Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab. Email: mba@gndec.ac.in."),
      ev("contact", "Business Administration: 0161 5064593."),
      ev("mbaFac", "Facilities: furnished class rooms with audio visual aids; separate AC seminar hall capacity 100; AC computer lab; departmental library (no room numbers printed).")
    ],
    website: "https://mba.gndec.ac.in/",
    facilitiesNote: "MBA Facilities PDF lists classrooms, an AC seminar hall (100 people), an AC computer lab and a library; it does not print room numbers or a floor plan."
  },
  {
    id: "mca",
    name: "Computer Applications",
    short: "MCA",
    status: "published",
    address: "First Floor, Block-3, Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab",
    floor: "First Floor",
    block: "Block-3",
    contacts: [
      phone("Department phone (GNDEC Contact Us)", "0161 5061314", "contact"),
      email("MCA email", "mca@gndec.ac.in", "mca"),
      email("BCA coordinator email", "bca@gndec.ac.in", "mca")
    ],
    evidence: [
      ev("mca", "Department of Computer Applications, First Floor, Block-3, Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab. Email: mca@gndec.ac.in."),
      ev("contact", "Computer Applications: 0161 5061314.")
    ],
    website: "https://mca.gndec.ac.in/"
  },
  {
    id: "architecture",
    name: "School of Architecture",
    short: "Architecture",
    status: "published",
    address: "GNDEC School of Architecture, Guru Nanak Dev Engineering College, Gill Park, Gill Road, Ludhiana 141006, Punjab (India)",
    floor: "",
    block: "",
    contacts: [
      phone("Architecture office", "0161-2502700", "archContact"),
      phone("Architecture office", "0161-5064501", "archContact"),
      phone("Architecture office", "+91 9779558874", "archContact"),
      phone("Architecture office", "+91 76965 21055", "archContact"),
      phone("Architecture office", "+91 8427866335", "archContact"),
      email("Architecture HoD", "hod_arch@gndec.ac.in", "archContact")
    ],
    evidence: [ev("archContact", "Address: GNDEC School of Architecture, Guru Nanak Dev Engineering College, Gill Park, Gill Road, Ludhiana 141006, Punjab (India). Phone: 0161-2502700, 0161-5064501, +91 9779558874, +91 76965 21055, +91 8427866335. Fax: 0161-2502240. Email: hod_arch@gndec.ac.in.")],
    note: "The official contact page publishes the school's campus address and phones but not a floor/block.",
    website: "https://architecture.gndec.ac.in/website1/"
  },
  {
    id: "cse",
    name: "Computer Science & Engineering",
    short: "CSE",
    status: "partial",
    address: "Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab",
    floor: "",
    block: "",
    contacts: [
      phone("Department phone", "0161-5064551", "cse"),
      email("Department email", "cse@gndec.ac.in", "cse")
    ],
    evidence: [
      ev("cse", "Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab. Email: cse@gndec.ac.in, Phone: 0161-5064551."),
      ev("cseRooms", "Class Rooms Infrastructure PDF lists rooms S-215, S-216, S-217, S-218, S-219, G-17, G-18 and a Departmental Library; no floor/block is printed."),
      ev("cseOffices", "Faculty Offices Infrastructure PDF lists offices by floor: Ground Floor (GF.1-GF.2), First Floor (FF.1-FF.2), Second Floor (SF.1-SF.14); no block is printed.")
    ],
    note: "The department page publishes contact details but no office room/floor/block. The CSE classroom and faculty-office PDFs publish rooms and floors without naming a block.",
    website: "https://cse.gndec.ac.in/"
  },
  {
    id: "it",
    name: "Information Technology",
    short: "IT",
    status: "partial",
    address: "Department of Information Technology, Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab",
    floor: "",
    block: "",
    contacts: [
      phone("Department phone (IT page)", "9915507920", "it"),
      phone("Department phone (GNDEC Contact Us)", "0161 5064549", "contact"),
      email("Department email", "it@gndec.ac.in", "it")
    ],
    evidence: [
      ev("it", "Department of Information Technology, Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab. E-mail: it@gndec.ac.in; Phone No.: 9915507920."),
      ev("itInfra", "Infrastructure PDF maps IT classrooms S-201 (2nd Floor, Block-2), G-12/G-13 (Ground Floor, Block-3), S-213/S-214 (2nd Floor, Block-3) and IT labs to floors/blocks."),
      ev("contact", "Information Technology: 0161 5064549.")
    ],
    note: "The department page does not print an office floor/block, but the official IT infrastructure PDF publishes room-level locations in Block-2 and Block-3 (see Rooms).",
    website: "https://it.gndec.ac.in/"
  },
  {
    id: "ee",
    name: "Electrical Engineering",
    short: "EE",
    status: "partial",
    address: "Department of Electrical Engineering, Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab",
    floor: "",
    block: "",
    contacts: [
      phone("Department phone", "0161-5064560", "ee"),
      email("HoD email", "kds@gndec.ac.in", "ee"),
      email("Department email", "cee@gndec.ac.in", "ee")
    ],
    evidence: [
      ev("ee", "Department of Electrical Engineering, Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab. E-mail: kds@gndec.ac.in, cee@gndec.ac.in. Contact No. 0161-506-4560."),
      ev("eeComp", "Computational Facilities PDF lists labs/rooms including Computational Lab, M & PLC Lab, Simulation and Research Lab, Measurement Lab, BEE Lab, Power System Lab, Electric Drives Lab, Departmental Library, G-4, G-5, F-101, Department Office and HOD Office; no floor/block is printed."),
      ev("contact", "Electrical Engineering: 0161 5064560.")
    ],
    note: "The department page publishes contact details but no office room/floor/block; the EE facilities PDF lists rooms without floors/blocks.",
    website: "https://ee.gndec.ac.in/"
  },
  {
    id: "ce",
    name: "Civil Engineering",
    short: "CE",
    status: "partial",
    address: "Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab",
    floor: "",
    block: "",
    contacts: [
      phone("Department phone (GNDEC Contact Us)", "0161 5064537", "contact"),
      email("Department email", "civil@gndec.ac.in", "ce")
    ],
    evidence: [
      ev("ce", "Civil Engineering department website; contact page lists civil@gndec.ac.in and department phone."),
      ev("contact", "Civil Engineering: 0161 5064537.")
    ],
    note: "The checked official Civil Engineering pages publish contact details but no office room, floor or block.",
    website: "https://ce.gndec.ac.in/"
  },
  {
    id: "me",
    name: "Mechanical & Production Engineering",
    short: "ME",
    status: "partial",
    address: "Guru Nanak Dev Engineering College, Ludhiana-141006, Punjab",
    floor: "",
    block: "",
    contacts: [
      phone("Department phone (GNDEC Contact Us)", "0161 5064578", "contact"),
      email("HoD email", "hms@gndec.ac.in", "me")
    ],
    evidence: [
      ev("me", "Mechanical & Production Engineering department website."),
      ev("meLab", "List of Laboratories and Class Rooms PDF names 18 labs/rooms but does not print room numbers, floors or blocks."),
      ev("contact", "Mechanical and Production Engineering: 0161 5064578.")
    ],
    note: "The checked official ME pages and lab list publish contacts and lab names but no office room, floor or block.",
    website: "https://me.gndec.ac.in/"
  }
];

/* Room-level facts: only from official department infrastructure PDFs. */
const rooms = [
  // IT department - official infrastructure PDF prints floor and block.
  { id: "room-s201", room: "S-201", name: "Class Room S-201", timetableRooms: ["S201"], floor: "2nd Floor", block: "Block-2", kind: "classroom", status: "published", location: "2nd Floor, Block-2", source: "itInfra", departmentId: "it", evidence: [ev("itInfra", "Class Room S-201 - 2nd Floor, Block-2")] },
  { id: "room-g12", room: "G-12", name: "Class Room G-12", timetableRooms: ["G12"], floor: "Ground Floor", block: "Block-3", kind: "classroom", status: "published", location: "Ground Floor, Block-3", source: "itInfra", departmentId: "it", evidence: [ev("itInfra", "Class Room G-12 - Ground Floor, Block-3")] },
  { id: "room-g13", room: "G-13", name: "Class Room G-13", timetableRooms: ["G13"], floor: "Ground Floor", block: "Block-3", kind: "classroom", status: "published", location: "Ground Floor, Block-3", source: "itInfra", departmentId: "it", evidence: [ev("itInfra", "Class Room G-13 - Ground Floor, Block-3")] },
  { id: "room-s213", room: "S-213", name: "Class Room S-213", timetableRooms: ["S213"], floor: "2nd Floor", block: "Block-3", kind: "classroom", status: "published", location: "2nd Floor, Block-3", source: "itInfra", departmentId: "it", evidence: [ev("itInfra", "Class Room S-213 - 2nd Floor, Block-3")] },
  { id: "room-s214", room: "S-214", name: "Class Room S-214", timetableRooms: ["S214"], floor: "2nd Floor", block: "Block-3", kind: "classroom", status: "published", location: "2nd Floor, Block-3", source: "itInfra", departmentId: "it", evidence: [ev("itInfra", "Class Room S-214 - 2nd Floor, Block-3")] },
  { id: "room-it-pl-lab", room: "PL Lab", name: "Project Lab (PL Lab)", aliases: ["pl lab", "project lab", "pl1 lab it dept"], timetableRooms: ["PL1 LAB IT DEPT"], floor: "1st Floor", block: "Block-3", kind: "lab", status: "published", location: "1st Floor, Block-3", source: "itInfra", departmentId: "it", evidence: [ev("itInfra", "Project Lab (PL Lab) - 1st Floor, Block-3")], note: "The official room timetable also has a PL LAB CSE DEPT label; this location is for the IT department Project Lab (PL Lab) from its infrastructure PDF." },
  { id: "room-it-os-lab", room: "OS Lab", name: "Operating System Lab (OS Lab)", aliases: ["os lab", "operating system lab", "os lab it dept"], timetableRooms: [], floor: "2nd Floor", block: "Block-2", kind: "lab", status: "published", location: "2nd Floor, Block-2", source: "itInfra", departmentId: "it", evidence: [ev("itInfra", "Operating System Lab (OS Lab) - 2nd Floor, Block-2")], note: "The room timetable uses separate OS LAB CSE DEPT and OS1 LAB IT DEPT labels; the official IT infrastructure PDF names this room simply OS Lab." },
  { id: "room-it-hw-lab", room: "HW Lab", name: "Hardware Lab (HW Lab)", aliases: ["hw lab", "hardware lab"], timetableRooms: ["HW LAB"], floor: "Ground Floor", block: "Block-3", kind: "lab", status: "published", location: "Ground Floor, Block-3", source: "itInfra", departmentId: "it", evidence: [ev("itInfra", "Hardware Lab (HW Lab) - Ground Floor, Block-3")] },
  { id: "room-it-dbms-lab", room: "DBMS Lab", name: "Database Management System Lab (DBMS Lab)", aliases: ["dbms lab", "dbms lab it dept", "database management system lab"], timetableRooms: ["DBMS LAB IT DEPT"], floor: "Ground Floor", block: "Block-3", kind: "lab", status: "published", location: "Ground Floor, Block-3", source: "itInfra", departmentId: "it", evidence: [ev("itInfra", "Database Management System Lab (DBMS Lab) - Ground Floor, Block-3")] },
  { id: "room-it-wd-lab", room: "WD Lab", name: "Web Development Lab (WD Lab)", aliases: ["wd lab", "wd lab it dept", "web development lab"], timetableRooms: ["WD LAB IT DEPT"], floor: "2nd Floor", block: "Block-2", kind: "lab", status: "published", location: "2nd Floor, Block-2", source: "itInfra", departmentId: "it", evidence: [ev("itInfra", "Web Development Lab (WD Lab) - 2nd Floor, Block-2")] },
  { id: "room-it-hpc-lab", room: "HPC Lab", name: "High Performance Computing Lab (HPC Lab)", aliases: ["hpc lab", "hpc lab it dept", "high performance computing lab"], timetableRooms: ["HPC LAB IT DEPT"], floor: "2nd Floor", block: "Block-2", kind: "lab", status: "published", location: "2nd Floor, Block-2", source: "itInfra", departmentId: "it", evidence: [ev("itInfra", "High Performance Computing Lab (HPC Lab) - 2nd Floor, Block-2")] },

  // CSE classrooms - official PDF lists rooms, seats and area but no floor/block.
  { id: "room-s215", room: "S-215", name: "CSE Class Room S-215", timetableRooms: ["S215"], floor: "", block: "", kind: "classroom", status: "partial", location: "Floor/block not published (listed as a CSE class room)", source: "cseRooms", departmentId: "cse", details: "75 seats; 1 projector; 1280 sq ft", evidence: [ev("cseRooms", "Room No. S-215, Projector: 01, 1280sqft, Seating Capacity: 75")], note: "The official CSE Class Rooms PDF does not print a floor or block for this room." },
  { id: "room-s216", room: "S-216", name: "CSE Class Room S-216", timetableRooms: ["S216"], floor: "", block: "", kind: "classroom", status: "partial", location: "Floor/block not published (listed as a CSE class room)", source: "cseRooms", departmentId: "cse", details: "75 seats; 1 projector; 1280 sq ft", evidence: [ev("cseRooms", "Room No. S-216, Projector: 01, 1280sqft, Seating Capacity: 75")], note: "The official CSE Class Rooms PDF does not print a floor or block for this room." },
  { id: "room-s217", room: "S-217", name: "CSE Class Room S-217", timetableRooms: ["S217"], floor: "", block: "", kind: "classroom", status: "partial", location: "Floor/block not published (listed as a CSE class room)", source: "cseRooms", departmentId: "cse", details: "75 seats; 1 projector; 1280 sq ft", evidence: [ev("cseRooms", "Room No. S-217, Projector: 01, 1280sqft, Seating Capacity: 75")], note: "The official CSE Class Rooms PDF does not print a floor or block for this room." },
  { id: "room-s218", room: "S-218", name: "CSE Class Room S-218", timetableRooms: ["S218"], floor: "", block: "", kind: "classroom", status: "partial", location: "Floor/block not published (listed as a CSE class room)", source: "cseRooms", departmentId: "cse", details: "75 seats; 1 projector; 1050 sq ft", evidence: [ev("cseRooms", "Room No. S-218, Projector: 01, 1050sqft, Seating Capacity: 75")], note: "The official CSE Class Rooms PDF does not print a floor or block for this room." },
  { id: "room-s219", room: "S-219", name: "CSE Class Room S-219", timetableRooms: ["S219"], floor: "", block: "", kind: "classroom", status: "partial", location: "Floor/block not published (listed as a CSE class room)", source: "cseRooms", departmentId: "cse", details: "75 seats; 1 projector; 1050 sq ft", evidence: [ev("cseRooms", "Room No. S-219, Projector: 01, 1050sqft, Seating Capacity: 75")], note: "The official CSE Class Rooms PDF does not print a floor or block for this room." },
  { id: "room-g17", room: "G-17", name: "CSE Class Room G-17", timetableRooms: ["G17"], floor: "", block: "", kind: "classroom", status: "partial", location: "Floor/block not published (listed as a CSE class room)", source: "cseRooms", departmentId: "cse", details: "75 seats; 1 projector; 1280 sq ft", evidence: [ev("cseRooms", "Room No. G-17, Projector: 01, 1280sqft, Seating Capacity: 75")], note: "The official CSE Class Rooms PDF does not print a floor or block for this room." },
  { id: "room-g18", room: "G-18", name: "CSE Class Room G-18", timetableRooms: ["G18"], floor: "", block: "", kind: "classroom", status: "partial", location: "Floor/block not published (listed as a CSE class room)", source: "cseRooms", departmentId: "cse", details: "75 seats; 1 projector; 1050 sq ft", evidence: [ev("cseRooms", "Room No. G-18, Projector: 01, 1050sqft, Seating Capacity: 75")], note: "The official CSE Class Rooms PDF does not print a floor or block for this room." },
  { id: "room-cse-dept-library", room: "CSE Departmental Library", name: "CSE Departmental Library", aliases: ["cse departmental library", "cse department library"], timetableRooms: [], floor: "", block: "", kind: "library", status: "partial", location: "Floor/block not published (listed as a CSE departmental facility)", source: "cseRooms", departmentId: "cse", details: "15 seats; 1 projector; 400 sq ft", evidence: [ev("cseRooms", "Departmental Library, Projector: 01, 400sqft, Seating Capacity: 15")], note: "The official CSE Class Rooms PDF does not print a floor or block." },
  {
    id: "cse-faculty-offices", room: "CSE Faculty Offices", name: "CSE Faculty Offices", aliases: ["cse faculty office", "cse faculty offices", "cse office"], timetableRooms: [], floor: "Ground Floor, First Floor, Second Floor", block: "", kind: "office-group", status: "partial",
    location: "Floors published: Ground Floor (GF.1-GF.2), First Floor (FF.1-FF.2), Second Floor (SF.1-SF.14). Block not published.",
    source: "cseOffices", departmentId: "cse", details: "Office codes: GF.1-GF.2, FF.1-FF.2, SF.1-SF.14",
    evidence: [ev("cseOffices", "Faculty Offices Infrastructure PDF lists Location (Floor): Ground Floor GF.1/GF.2; First Floor FF.1/FF.2; Second Floor SF.1-SF.14.")],
    note: "The official PDF prints office codes/floors and allotted faculty names in a table that is not reliably aligned in text extraction, so Pulse does not guess which individual faculty member sits in which office."
  },

  // ECE classrooms - official PDF gives capacities/sharing but no floor/block.
  { id: "room-g6", room: "G6", name: "ECE Class Room G6", timetableRooms: ["G6"], floor: "", block: "", kind: "classroom", status: "partial", location: "Floor/block not published (listed as an ECE class room)", source: "eceInfra", departmentId: "ece", details: "70 seats; shared; LCD projector; internet", evidence: [ev("eceInfra", "Class Room No. G6 - Shared - Capacity 70")], note: "The official ECE infrastructure PDF does not print a floor or block for its class rooms." },
  { id: "room-g7", room: "G7", name: "ECE Class Room G7", timetableRooms: ["G7"], floor: "", block: "", kind: "classroom", status: "partial", location: "Floor/block not published (listed as an ECE class room)", source: "eceInfra", departmentId: "ece", details: "70 seats; exclusive; LCD projector; internet", evidence: [ev("eceInfra", "Class Room No. G7 - Exclusive - Capacity 70")], note: "The official ECE infrastructure PDF does not print a floor or block for its class rooms." },
  { id: "room-g8", room: "G8", name: "ECE Class Room G8", timetableRooms: ["G8"], floor: "", block: "", kind: "classroom", status: "partial", location: "Floor/block not published (listed as an ECE class room)", source: "eceInfra", departmentId: "ece", details: "50 seats; exclusive; M.Tech classes", evidence: [ev("eceInfra", "Class Room No. G8 - Exclusive - Capacity 50 - M.Tech courses")], note: "The official ECE infrastructure PDF does not print a floor or block for its class rooms." },
  { id: "room-106", room: "106", name: "ECE Class Room 106", timetableRooms: [], floor: "", block: "", kind: "classroom", status: "partial", location: "Floor/block not published (listed as an ECE class room)", source: "eceInfra", departmentId: "ece", details: "70 seats; shared", evidence: [ev("eceInfra", "Class Room No. 106 - Shared - Capacity 70")], note: "The official ECE infrastructure PDF does not print a floor or block." },
  { id: "room-f107", room: "F107", name: "ECE Class Room F107", timetableRooms: ["F107"], floor: "", block: "", kind: "classroom", status: "partial", location: "Floor/block not published (listed as an ECE class room)", source: "eceInfra", departmentId: "ece", details: "70 seats; shared; LCD projector; internet", evidence: [ev("eceInfra", "Class Room No. F107 - Shared - Capacity 70")], note: "The official ECE infrastructure PDF does not print a floor or block." },
  { id: "room-f108", room: "F108", name: "ECE Class Room F108", timetableRooms: ["F108"], floor: "", block: "", kind: "classroom", status: "partial", location: "Floor/block not published (listed as an ECE class room)", source: "eceInfra", departmentId: "ece", details: "70 seats; exclusive; LCD projector", evidence: [ev("eceInfra", "Class Room No. F108 - Exclusive - Capacity 70")], note: "The official ECE infrastructure PDF does not print a floor or block." },

  // EE rooms/labs - official PDF lists room names but no floor/block.
  { id: "room-ee-comp-lab", room: "Computational Lab", name: "EE Computational Lab", aliases: ["computational lab", "ee computational lab"], timetableRooms: [], floor: "", block: "", kind: "lab", status: "partial", location: "Floor/block not published (listed in EE Computational Facilities PDF)", source: "eeComp", departmentId: "ee", evidence: [ev("eeComp", "1. Computational Lab")], note: "The official EE Computational Facilities PDF does not print floors or blocks." },
  { id: "room-ee-mplc-lab", room: "M & PLC Lab", name: "EE M & PLC Lab", aliases: ["m & plc lab", "m and plc lab", "m plc lab", "plc lab"], timetableRooms: [], floor: "", block: "", kind: "lab", status: "partial", location: "Floor/block not published (listed in EE Computational Facilities PDF)", source: "eeComp", departmentId: "ee", evidence: [ev("eeComp", "2. M & PLC Lab")], note: "The official EE Computational Facilities PDF does not print floors or blocks." },
  { id: "room-ee-sim-lab", room: "Simulation and Research Lab", name: "EE Simulation and Research Lab", aliases: ["simulation and research lab", "simulation lab"], timetableRooms: [], floor: "", block: "", kind: "lab", status: "partial", location: "Floor/block not published (listed in EE Computational Facilities PDF)", source: "eeComp", departmentId: "ee", evidence: [ev("eeComp", "3. Simulation and Research Lab")], note: "The official EE Computational Facilities PDF does not print floors or blocks." },
  { id: "room-ee-measurement-lab", room: "Measurement Lab", name: "EE Measurement Lab", aliases: ["measurement lab"], timetableRooms: [], floor: "", block: "", kind: "lab", status: "partial", location: "Floor/block not published (listed in EE Computational Facilities PDF)", source: "eeComp", departmentId: "ee", evidence: [ev("eeComp", "4. Measurement Lab")], note: "The official EE Computational Facilities PDF does not print floors or blocks." },
  { id: "room-ee-bee-lab", room: "BEE Lab", name: "EE BEE Lab", aliases: ["bee lab", "basic electrical engineering lab"], timetableRooms: [], floor: "", block: "", kind: "lab", status: "partial", location: "Floor/block not published (listed in EE Computational Facilities PDF)", source: "eeComp", departmentId: "ee", evidence: [ev("eeComp", "5. BEE Lab")], note: "The official EE Computational Facilities PDF does not print floors or blocks. The room timetable also has a separate BEE LAB 1 label." },
  { id: "room-ee-power-lab", room: "Power System Lab", name: "EE Power System Lab", aliases: ["power system lab"], timetableRooms: [], floor: "", block: "", kind: "lab", status: "partial", location: "Floor/block not published (listed in EE Computational Facilities PDF)", source: "eeComp", departmentId: "ee", evidence: [ev("eeComp", "6. Power System Lab")], note: "The official EE Computational Facilities PDF does not print floors or blocks." },
  { id: "room-ee-drives-lab", room: "Electric Drives Lab", name: "EE Electric Drives Lab", aliases: ["electric drives lab", "drives lab"], timetableRooms: [], floor: "", block: "", kind: "lab", status: "partial", location: "Floor/block not published (listed in EE Computational Facilities PDF)", source: "eeComp", departmentId: "ee", evidence: [ev("eeComp", "7. Electric Drives Lab")], note: "The official EE Computational Facilities PDF does not print floors or blocks." },
  { id: "room-ee-g4", room: "G-4", name: "EE Room G-4", timetableRooms: [], floor: "", block: "", kind: "room", status: "partial", location: "Floor/block not published (listed in EE Computational Facilities PDF)", source: "eeComp", departmentId: "ee", evidence: [ev("eeComp", "9. G-4")], note: "The official EE Computational Facilities PDF does not print floors or blocks; G-4 is not present in the room timetable snapshot." },
  { id: "room-ee-g5", room: "G-5", name: "EE Room G-5", timetableRooms: ["G5"], floor: "", block: "", kind: "room", status: "partial", location: "Floor/block not published (listed in EE Computational Facilities PDF)", source: "eeComp", departmentId: "ee", evidence: [ev("eeComp", "10. G-5")], note: "The official EE Computational Facilities PDF does not print floors or blocks." },
  { id: "room-ee-f101", room: "F-101", name: "EE Room F-101", timetableRooms: ["F101"], floor: "", block: "", kind: "room", status: "partial", location: "Floor/block not published (listed in EE Computational Facilities PDF)", source: "eeComp", departmentId: "ee", evidence: [ev("eeComp", "11. F-101")], note: "The official EE Computational Facilities PDF does not print floors or blocks." }
];

const notPublished = [
  { id: "admission-cell-office", topic: "Admission Cell office / room / floor / block", status: "not-published", summary: "The official GNDEC prospectus (IB26 p.7) publishes six Admission Cell phone numbers, but the checked official sources do not publish a room, floor or block for the Admission Cell.", relatedId: "admission-cell" },
  { id: "hostel-coordinates", topic: "Hostel exact blocks and coordinates", status: "not-published", summary: "Hostel 1, 2, 4 and 5 are listed as campus hostels with published warden/caretaker contacts, but their exact blocks/coordinates are not published in the checked official sources." },
  { id: "library-building", topic: "Central Library building/block and coordinates", status: "not-published", summary: "The library page, library website floor guide and official layout plan publish the Ground Floor Reference Desk/OPAC, floor-by-floor sections, entrance and stairs on the Ground and First Floors, but the library building/block number and coordinates are not printed in the checked official sources." },
  { id: "department-offices-unpublished", topic: "Office floor/block for CE, CSE, IT, EE and ME", status: "not-published", summary: "Official department pages for CE, CSE, IT, EE and ME publish contacts and websites, but no office room/floor/block. Published exceptions: Applied Sciences (First Floor, Admin Block), ECE (Ground Floor, Electronics Block), MBA and MCA (First Floor, Block-3)." },
  { id: "timetable-room-locations", topic: "Floor/block for rooms not named in an infrastructure PDF", status: "not-published", summary: "Room-level floor/block facts are available only for rooms named in official department infrastructure PDFs (IT, CSE, ECE, EE). Other timetable room codes (for example F102-F106, F111-F114, G1-G3, G10-G16, S202-S205) have no published floor/block in the checked official sources." },
  { id: "campus-routes", topic: "Turn-by-turn campus routes, shortest paths, lifts and step-free routes", status: "not-published", summary: "Official GNDEC pages, department PDFs and the library layout plan checked publish addresses, some floors/blocks/rooms and the library's marked stairs, but no surveyed campus route graph, building-to-building distances or shortest paths, lift locations, or accessible/step-free route map. Pulse will not invent a route or direction." },
  { id: "teacher-individual-offices", topic: "Individual teacher offices / cabins", status: "not-published", summary: "Faculty directory and roster records mostly leave the office field blank. The checked official faculty directory publishes an office for Dr. Munish Rattan (Ground Floor, Electronics Block); other individual teacher/cabin locations are not published, so Pulse will not guess them (department office addresses are listed separately)." }
];

export function buildLocations(nowIso) {
  const used = new Map();
  const addSource = (key) => {
    if (!key || used.has(key) || !LOCATION_SOURCES[key]) return;
    used.set(key, { id: key, ...LOCATION_SOURCES[key] });
  };
  for (const e of college.evidence) addSource(e.source);
  for (const linkItem of college.mapLinks) addSource(linkItem.source);
  for (const e of college.howToReach ? [college.howToReach] : []) addSource(e.source);
  for (const c of college.phones || []) addSource(c.source);
  for (const p of places) {
    for (const e of p.evidence || []) addSource(e.source);
    for (const c of p.contacts || []) addSource(c.source);
    for (const h of p.hours || []) addSource(h.source);
    for (const m of p.mapLinks || []) addSource(m.source);
  }
  for (const d of departments) {
    for (const e of d.evidence || []) addSource(e.source);
    for (const c of d.contacts || []) addSource(c.source);
  }
  for (const r of rooms) {
    addSource(r.source);
    for (const e of r.evidence || []) addSource(e.source);
  }
  return {
    generatedAt: nowIso,
    checkedAt: CHECKED_AT,
    title: "Verified GNDEC campus locations, offices and facilities",
    note: "Curated only from official GNDEC pages and official department PDFs. Entries explicitly state when a room, floor, block or coordinate is not published; no location is estimated from satellite imagery or copied from unofficial apps.",
    sources: [...used.values()],
    college,
    places,
    departments,
    rooms,
    notPublished
  };
}
