export interface BusinessSettings {
  name: string;
  shortName: string;
  established: string;
  establishedIso: string;
  address: string;
  streetAddress: string;
  locality: string;
  region: string;
  postalCode: string;
  country: string;
  phone: string;
  phoneHref: string;
  whatsapp: string;
  email: string;
  hours: string;
  hoursNote: string;
}

export interface SocialSettings {
  facebook: string;
  instagram: string;
  youtube: string;
}

export interface HomepageSettings {
  heroEyebrow: string;
  heroTitle: string;
  heroDescription: string;
  heroPrimaryCta: string;
  heroSecondaryCta: string;
  aboutSummary: string;
}

export interface AboutSettings {
  introTitle: string;
  introBody: string;
  missionTitle: string;
  missionBody: string;
  scopeBody: string;
}

export interface SeoSettings {
  defaultTitle: string;
  defaultDescription: string;
  homeTitle: string;
  homeDescription: string;
  aboutTitle: string;
  aboutDescription: string;
  servicesTitle: string;
  servicesDescription: string;
  projectsTitle: string;
  projectsDescription: string;
  contactTitle: string;
  contactDescription: string;
}

export interface SiteSettingsBundle {
  business: BusinessSettings;
  social: SocialSettings;
  homepage: HomepageSettings;
  about: AboutSettings;
  seo: SeoSettings;
}

export interface ServiceItem {
  id: string;
  slug: string;
  title: string;
  category: 'installation' | 'system' | 'subsidy' | 'maintenance';
  summary: string;
  description: string;
  suitable_for: string;
  key_considerations: string[];
  icon_name: string;
  display_order: number;
  is_featured: boolean;
  is_published: boolean;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  display_order: number;
  is_published: boolean;
}

export interface ProjectMediaItem {
  id: string;
  storage_path: string;
  public_url: string;
  alt_text: string;
}

export interface ProjectItem {
  id: string;
  slug: string;
  title: string;
  location: string;
  system_type: 'on-grid' | 'hybrid' | 'off-grid' | 'commercial' | 'maintenance';
  capacity_kw: number | null;
  completion_date: string | null;
  description: string;
  status: 'draft' | 'published';
  is_featured: boolean;
  display_order: number;
  media: ProjectMediaItem[];
}

export const DEFAULT_SETTINGS: SiteSettingsBundle = {
  business: {
    name: 'Meera Enterprises (Solar)',
    shortName: 'Meera Enterprises',
    established: '24 June 2025',
    establishedIso: '2025-06-24',
    address:
      'Lakhanpur, Shahganj Road, Near Kamla Nehru School, Jaunpur, Uttar Pradesh 222001, India',
    streetAddress: 'Lakhanpur, Shahganj Road, Near Kamla Nehru School',
    locality: 'Jaunpur',
    region: 'Uttar Pradesh',
    postalCode: '222001',
    country: 'India',
    phone: '+91 7800559676',
    phoneHref: '+917800559676',
    whatsapp: '917800559676',
    email: 'meeraenterprises62jnp@gmail.com',
    hours: 'Monday–Sunday, 10:00 AM–10:00 PM',
    hoursNote: 'Site surveys and calls are scheduled during working hours.',
  },
  social: {
    facebook: 'https://www.facebook.com/share/1EUzsJh7Lz/',
    instagram: 'https://www.instagram.com/meera_solar',
    youtube: 'https://youtube.com/@meerasolar',
  },
  homepage: {
    heroEyebrow: 'Solar Energy Services · Jaunpur, Uttar Pradesh',
    heroTitle: 'Practical rooftop solar built for homes and businesses in Jaunpur',
    heroDescription:
      'Meera Enterprises (Solar) plans, supplies, and installs on-grid, hybrid, and off-grid solar systems—along with documentation assistance for PM Surya Ghar Muft Bijli Yojana, net metering, and ongoing inverter maintenance.',
    heroPrimaryCta: 'Get free site survey',
    heroSecondaryCta: 'Explore services',
    aboutSummary:
      'Established on 24 June 2025 in Lakhanpur on Shahganj Road, Meera Enterprises (Solar) helps homeowners, shops, and commercial sites across Jaunpur evaluate roof suitability, choose the right solar system architecture, and handle installation and maintenance with clear, straightforward guidance.',
  },
  about: {
    introTitle: 'Local solar engineering and honest guidance in Jaunpur',
    introBody:
      'Founded on 24 June 2025 near Kamla Nehru School on Shahganj Road in Lakhanpur, Meera Enterprises (Solar) focuses on practical rooftop solar installations for residential and commercial sites across Jaunpur district. Before recommending a system size or component mix, we look at roof orientation, shading, sanctioned load, electricity usage patterns, and grid reliability.',
    missionTitle: 'Our approach',
    missionBody:
      'Solar is a long-term infrastructure decision. We aim to explain on-grid, hybrid, and off-grid options clearly—covering equipment selection, mounting safety, net-metering steps, subsidy documentation workflows, and post-installation upkeep—without inflated savings promises or hidden terms.',
    scopeBody:
      'We support projects across Lakhanpur, Shahganj Road, Puranpur, Muftiganj, Badshahpur, Sarai Khawaja, Machhlishahr, Kerakat, and surrounding areas of Jaunpur district. Equipment we handle includes products from Tata Power Solar, Adani Solar, Luminous, Deye, and Eastman, selected according to system requirements and local availability.',
  },
  seo: {
    defaultTitle: 'Meera Enterprises (Solar) | Solar Installation in Jaunpur, UP',
    defaultDescription:
      'Residential and commercial solar installation, on-grid, hybrid, and off-grid systems, PM Surya Ghar documentation assistance, net metering, and inverter maintenance in Jaunpur, Uttar Pradesh.',
    homeTitle: 'Solar Installation in Jaunpur | Meera Enterprises (Solar)',
    homeDescription:
      'Meera Enterprises (Solar) provides rooftop solar installation, EPC vendor services, PM Surya Ghar assistance, net metering, and inverter repair across Lakhanpur, Shahganj Road, and Jaunpur district.',
    aboutTitle: 'About Meera Enterprises (Solar) | Jaunpur, Uttar Pradesh',
    aboutDescription:
      'Learn about Meera Enterprises (Solar), established 24 June 2025 in Lakhanpur, Shahganj Road, Jaunpur. Our approach to residential and commercial solar installations and local service coverage.',
    servicesTitle: 'Solar Services & Systems | Meera Enterprises (Solar) Jaunpur',
    servicesDescription:
      'Explore residential, commercial, on-grid, hybrid, and off-grid solar installation, EPC vendor services, PM Surya Ghar assistance, net metering, AMC, cleaning, and inverter repair in Jaunpur.',
    projectsTitle: 'Project Gallery | Meera Enterprises (Solar) Jaunpur',
    projectsDescription:
      'Completed and verified solar installation documentation from Meera Enterprises (Solar) in Jaunpur, Uttar Pradesh.',
    contactTitle: 'Contact & Free Site Survey | Meera Enterprises (Solar) Jaunpur',
    contactDescription:
      'Visit Meera Enterprises (Solar) at Lakhanpur, Shahganj Road, Near Kamla Nehru School, Jaunpur 222001, or call +91 7800559676 to request a site survey.',
  },
};

export const BRANDS_HANDLED = [
  { name: 'Tata Power Solar', note: 'Modules & systems handled' },
  { name: 'Adani Solar', note: 'Solar modules handled' },
  { name: 'Luminous', note: 'Inverters & battery solutions' },
  { name: 'Deye', note: 'Hybrid & on-grid inverters' },
  { name: 'Eastman', note: 'Solar batteries & inverters' },
] as const;

export const SERVICE_AREAS = [
  'Lakhanpur',
  'Shahganj Road',
  'Puranpur',
  'Muftiganj',
  'Badshahpur',
  'Sarai Khawaja',
  'Machhlishahr',
  'Kerakat',
  'Other areas throughout Jaunpur district',
] as const;

export const SYSTEM_TYPES = [
  {
    id: 'on-grid',
    title: 'On-Grid Solar',
    tagline: 'Grid-tied · No battery bank',
    summary:
      'Connects directly to the utility electricity supply and exports surplus daytime generation via a bi-directional net meter.',
    bestFor: 'Sites with reliable grid availability aiming to lower daytime utility consumption without maintaining batteries.',
    outageBehavior: 'Automatically shuts down during power cuts for utility line safety (anti-islanding).',
    keyNote: 'Subject to utility net-metering approval and sanctioned load compatibility.',
  },
  {
    id: 'hybrid',
    title: 'Hybrid Solar',
    tagline: 'Grid-tied · With battery backup',
    summary:
      'Combines solar panels, a hybrid inverter, battery storage, and grid connectivity in one coordinated system.',
    bestFor: 'Homes and businesses in areas with frequent outages that need backup for essential loads plus grid sync.',
    outageBehavior: 'Continues supplying selected backup circuits from batteries and solar when the grid fails.',
    keyNote: 'Higher upfront cost due to batteries; load prioritization matters during sizing.',
  },
  {
    id: 'off-grid',
    title: 'Off-Grid Solar',
    tagline: 'Standalone · Battery powered',
    summary:
      'Operates independently of the electricity grid by storing generated solar energy in a dedicated battery bank.',
    bestFor: 'Locations with weak or unavailable grid supply, remote premises, or independent backup needs.',
    outageBehavior: 'Unaffected by grid outages; runtime depends on battery capacity and sunlight.',
    keyNote: 'Does not feed power to the grid or require net-metering approval.',
  },
] as const;

export const INSTALLATION_PROCESS = [
  {
    step: '01',
    title: 'Initial Enquiry & Bill Review',
    description:
      'Share your roof type, location in Jaunpur, and typical electricity usage by phone, WhatsApp, or the enquiry form.',
  },
  {
    step: '02',
    title: 'On-Site Roof Survey',
    description:
      'We inspect roof area, parapet height, shading obstacles, inverter placement, earthing points, and meter load.',
  },
  {
    step: '03',
    title: 'System Design & Written Quote',
    description:
      'You receive a clear breakdown recommending on-grid, hybrid, or off-grid architecture along with equipment specifications.',
  },
  {
    step: '04',
    title: 'Documentation & Installation',
    description:
      'Once approved, we coordinate mounting structure assembly, panels, wiring, earthing, and required paperwork steps.',
  },
  {
    step: '05',
    title: 'Commissioning & Ongoing Care',
    description:
      'After safety checks and handover (plus DISCOM net-metering steps where applicable), we remain available for AMC, cleaning, and inverter support.',
  },
] as const;

export const WHY_CHOOSE_POINTS = [
  {
    title: 'Local Presence in Jaunpur',
    description:
      'Based on Shahganj Road in Lakhanpur, we are reachable in person and by phone for surveys, wiring follow-ups, and maintenance calls across the district.',
  },
  {
    title: 'Honest Sizing Without Hype',
    description:
      'We recommend systems around your actual roof conditions and load profile—without inventing guaranteed savings percentages or unverified claims.',
  },
  {
    title: 'All Three System Architectures',
    description:
      'From net-metered on-grid setups to battery-backed hybrid and standalone off-grid plants, we explain the trade-offs clearly before you decide.',
  },
  {
    title: 'Post-Installation Support',
    description:
      'Beyond mounting and commissioning, we assist with preventive AMC visits, panel cleaning, and inverter diagnostics during working hours (10 AM–10 PM, daily).',
  },
] as const;

export const DEFAULT_SERVICES: ServiceItem[] = [
  {
    id: 'default-1',
    slug: 'residential-solar-installation',
    title: 'Residential Solar Installation',
    category: 'installation',
    summary:
      'End-to-end rooftop solar assessment, structural mounting, wiring, and commissioning tailored for homes in Jaunpur.',
    description:
      'We assess your terrace or roof structure, daytime shading, monthly electricity bills, and sanctioned meter load before proposing a residential solar system. Installation covers mounting structures, panels, inverter setup, AC/DC protection, earthing, and testing.',
    suitable_for:
      'Independent homeowners, duplexes, and multi-storey residences looking to generate electricity on an available roof.',
    key_considerations: [
      'Available shadow-free rooftop area and structural strength',
      'Sanctioned electricity load and average monthly consumption',
      'Choice between on-grid, hybrid, or off-grid architecture',
      'Local DISCOM inspection and net-metering timelines where applicable',
    ],
    icon_name: 'home',
    display_order: 1,
    is_featured: true,
    is_published: true,
  },
  {
    id: 'default-2',
    slug: 'commercial-solar-installation',
    title: 'Commercial Solar Installation',
    category: 'installation',
    summary:
      'Rooftop solar planning and installation for shops, offices, schools, clinics, warehouses, and local businesses.',
    description:
      'Commercial premises generally consume more power during daytime operating hours, making rooftop solar practical to evaluate alongside operating load profiles. We handle site evaluation, electrical planning, mounting fabrication, and safe commissioning.',
    suitable_for:
      'Retail shops, showrooms, educational institutions, hospitals, workshops, offices, and small factories.',
    key_considerations: [
      'Daytime load profile and peak demand patterns',
      'Roof waterproofing, parapet clearance, and walkway access for cleaning',
      'Three-phase electrical distribution and transformer capacity',
      'Preventive maintenance scheduling to protect uptime',
    ],
    icon_name: 'building',
    display_order: 2,
    is_featured: true,
    is_published: true,
  },
  {
    id: 'default-3',
    slug: 'on-grid-solar-systems',
    title: 'On-Grid Solar Systems',
    category: 'system',
    summary:
      'Grid-tied solar systems without batteries that synchronize with the utility supply using bi-directional net metering.',
    description:
      'On-grid systems feed generated solar electricity directly into your premises and export surplus daytime power back to the utility grid via a net meter. Because no battery bank is required, upfront component count and ongoing battery replacement needs are lower. Standard on-grid inverters shut down automatically during utility outages for safety.',
    suitable_for:
      'Homes and businesses connected to a reliable utility grid seeking lower maintenance and net-metering eligibility.',
    key_considerations: [
      'Shuts off during power cuts (anti-islanding safety requirement)',
      'Depends on utility net-metering approval and bi-directional meter installation',
      'No battery storage cost or periodic battery replacement',
      'Actual bill reduction depends on generation, tariff slabs, and consumption',
    ],
    icon_name: 'grid',
    display_order: 3,
    is_featured: true,
    is_published: true,
  },
  {
    id: 'default-4',
    slug: 'hybrid-solar-systems',
    title: 'Hybrid Solar Systems',
    category: 'system',
    summary:
      'Combined grid-tied solar generation with battery storage for backup power during outages plus net-metering capability.',
    description:
      'A hybrid solar system pairs solar panels with a hybrid inverter and battery bank while staying connected to the utility grid. Daytime solar powers connected loads, charges batteries, and can export surplus power where net metering is approved—while keeping selected essential circuits running when grid power drops.',
    suitable_for:
      'Properties experiencing frequent power cuts that want both solar generation and dependable backup power.',
    key_considerations: [
      'Higher upfront investment due to battery bank and hybrid inverter',
      'Requires selecting critical backup loads versus full-home load',
      'Battery chemistry, warranty terms, and ambient temperature placement',
      'Proper inverter configuration for grid export vs reserve charge levels',
    ],
    icon_name: 'layers',
    display_order: 4,
    is_featured: true,
    is_published: true,
  },
  {
    id: 'default-5',
    slug: 'off-grid-solar-systems',
    title: 'Off-Grid Solar Systems',
    category: 'system',
    summary:
      'Standalone solar-plus-battery installations engineered to operate independently of the utility power grid.',
    description:
      'Off-grid systems store solar energy in batteries to run connected appliances without relying on a grid connection or net meter. System sizing must account for both daily energy consumption and desired hours of backup autonomy during cloudy weather.',
    suitable_for:
      'Locations without dependable grid access, agricultural setups, remote buildings, or independent backup needs.',
    key_considerations: [
      'No grid export or net-metering dependency',
      'Battery bank capacity directly governs overnight and cloudy-day runtime',
      'Requires careful load auditing for motors, pumps, or air conditioning',
      'Routine battery maintenance checks or BMS monitoring',
    ],
    icon_name: 'battery',
    display_order: 5,
    is_featured: false,
    is_published: true,
  },
  {
    id: 'default-6',
    slug: 'epc-vendor-services',
    title: 'EPC Vendor Services',
    category: 'installation',
    summary:
      'Structured engineering, procurement, and construction coordination for turnkey solar projects in and around Jaunpur.',
    description:
      'For institutional, commercial, or developer-led requirements, we coordinate site engineering, component procurement, civil/mechanical mounting, DC/AC cabling, earthing, lightning protection, and commissioning handover.',
    suitable_for:
      'Commercial building owners, institutions, builders, and project stakeholders seeking coordinated execution.',
    key_considerations: [
      'Clear scope definition, bill of materials, and safety specifications',
      'Structural load checks and wind-resistant mounting design',
      'Cable routing, earthing resistance, and protection switchgear checks',
      'Handover documentation and post-commissioning maintenance plan',
    ],
    icon_name: 'wrench',
    display_order: 6,
    is_featured: false,
    is_published: true,
  },
  {
    id: 'default-7',
    slug: 'pm-surya-ghar-assistance',
    title: 'PM Surya Ghar Muft Bijli Yojana Assistance',
    category: 'subsidy',
    summary:
      'Step-by-step guidance through portal registration, feasibility steps, and documentation requirements under the scheme.',
    description:
      'We help residential applicants understand current eligibility rules, prepare required documents, track portal workflow steps, and coordinate installation details required for verification. Subsidy eligibility, portal rules, and disbursement amounts are determined strictly by the Government of India and the local DISCOM—not by Meera Enterprises.',
    suitable_for:
      'Grid-connected residential homeowners exploring rooftop solar under the PM Surya Ghar Muft Bijli Yojana.',
    key_considerations: [
      'Scheme rules, subsidy caps, and eligible component lists can change',
      'Final approval and disbursement remain solely with government authorities and DISCOMs',
      'Requires matching consumer name, bank details, and electricity bill records',
      'Confirm current official guidelines at pmsuryaghar.gov.in before deciding',
    ],
    icon_name: 'file-check',
    display_order: 7,
    is_featured: true,
    is_published: true,
  },
  {
    id: 'default-8',
    slug: 'subsidy-documentation-assistance',
    title: 'Subsidy Documentation Assistance',
    category: 'subsidy',
    summary:
      'Organized preparation and review of application paperwork, bills, identity records, and inspection submissions.',
    description:
      'Delays in rooftop solar approvals often stem from mismatched consumer names, incomplete technical records, or unclear uploads. We assist with compiling required documents accurately before submission so applications move cleanly through official review.',
    suitable_for:
      'Residential solar customers preparing paperwork for rooftop solar subsidy applications and inspections.',
    key_considerations: [
      'Ensure electricity bill, Aadhaar/ID, and bank account details match accurately',
      'Retain copies of serial numbers, invoices, and inspection photos',
      'Processing timelines depend on utility and portal verification queues',
      'Documentation support does not guarantee subsidy approval',
    ],
    icon_name: 'clipboard',
    display_order: 8,
    is_featured: false,
    is_published: true,
  },
  {
    id: 'default-9',
    slug: 'net-metering-assistance',
    title: 'Net-Metering Assistance',
    category: 'subsidy',
    summary:
      'Coordination support for utility feasibility checks, bi-directional meter applications, and grid synchronization steps.',
    description:
      'Connecting an on-grid or hybrid solar system to the local electricity distribution network involves utility applications, technical inspection, and bi-directional meter replacement. We assist with preparing forms and coordinating site inspection readiness.',
    suitable_for:
      'On-grid and hybrid rooftop solar owners seeking utility grid synchronization.',
    key_considerations: [
      'Sanctioned load limits relative to proposed solar system capacity',
      'Proper earthing, ACDB isolation, and anti-islanding compliance before inspection',
      'Meter testing and billing-cycle updates are performed by the local DISCOM',
      'Approval lead times vary by utility subdivision',
    ],
    icon_name: 'activity',
    display_order: 9,
    is_featured: false,
    is_published: true,
  },
  {
    id: 'default-10',
    slug: 'annual-maintenance-contracts',
    title: 'Annual Maintenance Contracts (AMC)',
    category: 'maintenance',
    summary:
      'Scheduled preventive inspections covering modules, mounting fasteners, junction boxes, earthing, and inverter health.',
    description:
      'Consistent generation depends on catching loose connections, dust buildup, shading changes, or minor electrical faults early. Our AMC plans schedule periodic visual, mechanical, and electrical checks tailored to residential and commercial sites.',
    suitable_for:
      'Existing solar owners and commercial facilities looking for predictable preventive upkeep.',
    key_considerations: [
      'Recommended inspection frequency based on local dust and site environment',
      'Includes fastener tightness, DC/AC terminal checks, and inverter error-log review',
      'Helps identify performance dips before equipment faults worsen',
      'Spare parts and third-party warranty claims follow OEM terms',
    ],
    icon_name: 'shield-check',
    display_order: 10,
    is_featured: false,
    is_published: true,
  },
  {
    id: 'default-11',
    slug: 'solar-panel-cleaning',
    title: 'Solar Panel Cleaning',
    category: 'maintenance',
    summary:
      'Safe, non-abrasive panel cleaning service to remove dust, bird droppings, and debris from rooftop arrays.',
    description:
      'Dust accumulation during dry northern Indian seasons reduces sunlight reaching solar cells. We clean modules using soft tools and appropriate water practices during cooler morning or evening hours to protect panel glass coatings.',
    suitable_for:
      'Homeowners and commercial rooftops with dust buildup, nearby trees, or road-side particulate exposure.',
    key_considerations: [
      'Performed in early morning or late afternoon when glass surfaces are cool',
      'Avoids harsh detergents, metal scrapers, or abrasive pads',
      'Includes visual check for cracked glass, loose clamps, or shading',
      'Cleaning frequency depends on local dust and rainfall patterns',
    ],
    icon_name: 'droplets',
    display_order: 11,
    is_featured: false,
    is_published: true,
  },
  {
    id: 'default-12',
    slug: 'inverter-repair-maintenance',
    title: 'Inverter Repair & Maintenance',
    category: 'maintenance',
    summary:
      'Fault diagnostics, troubleshooting, and service support for on-grid, hybrid, and off-grid solar inverters.',
    description:
      'When an inverter shows error codes, grid-voltage trips, battery charging issues, or unexpected shutdowns, accurate diagnosis prevents unnecessary replacement. We inspect error logs, DC string voltages, AC supply quality, and wiring integrity across equipment brands we handle including Tata Power Solar, Adani Solar, Luminous, Deye, and Eastman.',
    suitable_for:
      'Solar owners experiencing fault warnings, generation drops, battery charging issues, or inverter shutdowns.',
    key_considerations: [
      'Warranty-covered faults are coordinated with OEM service terms',
      'Grid over/under-voltage trips can stem from utility supply rather than hardware failure',
      'Earthing and surge-protection checks matter after storms',
      'Service availability follows working hours (Monday–Sunday, 10:00 AM–10:00 PM)',
    ],
    icon_name: 'cpu',
    display_order: 12,
    is_featured: true,
    is_published: true,
  },
];

export const DEFAULT_FAQS: FaqItem[] = [
  {
    id: 'faq-1',
    question: 'How is the cost of a solar installation calculated in Jaunpur?',
    answer:
      'Solar system pricing depends on capacity (kW), system type (on-grid, hybrid, or off-grid), battery requirement, roof height and mounting structure needs, wiring distance, and chosen component brands. We provide a written, site-specific estimate after inspecting your roof and electricity bill.',
    display_order: 1,
    is_published: true,
  },
  {
    id: 'faq-2',
    question: 'Which solar system type should I choose: on-grid, hybrid, or off-grid?',
    answer:
      'On-grid systems fit locations with reliable electricity supply where you want grid synchronization via net metering without battery cost. Hybrid systems add battery backup for areas with frequent power cuts while keeping grid connectivity. Off-grid systems operate independently on batteries where grid power is unreliable or unavailable.',
    display_order: 2,
    is_published: true,
  },
  {
    id: 'faq-3',
    question: 'Do you assist with PM Surya Ghar Muft Bijli Yojana and net-metering paperwork?',
    answer:
      'Yes. We assist homeowners with understanding current eligibility requirements, preparing documentation, and coordinating net-metering inspection steps. Final eligibility, approvals, meter replacement, and any subsidy disbursement are governed solely by the Government of India and the local DISCOM.',
    display_order: 3,
    is_published: true,
  },
  {
    id: 'faq-4',
    question: 'Which brands of solar panels and inverters do you handle?',
    answer:
      'Depending on system design and availability, we work with equipment from Tata Power Solar, Adani Solar, Luminous, Deye, and Eastman. Specific model selections, warranties, and OEM service coverage are confirmed in your written proposal.',
    display_order: 4,
    is_published: true,
  },
  {
    id: 'faq-5',
    question: 'Do you repair hybrid, on-grid, and off-grid solar inverters?',
    answer:
      'Yes. We provide diagnostics, wiring and protection checks, and maintenance support for common inverter error codes, grid-voltage trips, and battery charging issues. Units still under manufacturer warranty are assessed in line with OEM warranty procedures.',
    display_order: 5,
    is_published: true,
  },
  {
    id: 'faq-6',
    question: 'How long does a residential rooftop solar installation typically take?',
    answer:
      'Physical mounting and electrical installation for a standard residential rooftop commonly take a few working days once materials arrive and roof readiness is confirmed. Utility net-metering approvals, inspections, and subsidy portal processing follow separate DISCOM and government timelines.',
    display_order: 6,
    is_published: true,
  },
  {
    id: 'faq-7',
    question: 'Do you guarantee a specific electricity bill reduction or savings percentage?',
    answer:
      'No. Actual solar generation and bill savings vary widely based on system size, roof orientation, shading, seasonal sunlight, dust levels, electricity tariff slab, and household or business usage habits. Any visual bill example on this website is strictly illustrative.',
    display_order: 7,
    is_published: true,
  },
  {
    id: 'faq-8',
    question: 'What areas do you serve and what are your working hours?',
    answer:
      'We are based at Lakhanpur, Shahganj Road, Near Kamla Nehru School, Jaunpur, Uttar Pradesh 222001, and serve Lakhanpur, Shahganj Road, Puranpur, Muftiganj, Badshahpur, Sarai Khawaja, Machhlishahr, Kerakat, and other areas across Jaunpur district. We operate Monday–Sunday, 10:00 AM–10:00 PM.',
    display_order: 8,
    is_published: true,
  },
];

export const ENQUIRY_SERVICE_OPTIONS = [
  'Residential Solar Installation',
  'Commercial Solar Installation',
  'On-Grid Solar System',
  'Hybrid Solar System',
  'Off-Grid Solar System',
  'EPC Vendor Services',
  'PM Surya Ghar Muft Bijli Yojana Assistance',
  'Subsidy Documentation Assistance',
  'Net-Metering Assistance',
  'Annual Maintenance Contract (AMC)',
  'Solar Panel Cleaning',
  'Inverter Repair & Maintenance',
  'General Enquiry / Site Survey',
] as const;

export function buildWhatsAppUrl(whatsappDigits: string, message: string): string {
  const cleanDigits = whatsappDigits.replace(/\D/g, '') || '917800559676';
  return `https://wa.me/${cleanDigits}?text=${encodeURIComponent(message)}`;
}

export function buildDefaultWhatsAppMessage(): string {
  return 'Hello Meera Enterprises (Solar), I would like to enquire about solar installation / site survey in Jaunpur.';
}
