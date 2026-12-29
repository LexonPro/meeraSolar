-- ==============================================================================
-- Meera Enterprises (Solar) — Verified Initial Seed Data
-- Contains ONLY verified business details, factual services, and rewritten FAQs.
-- Intentionally contains ZERO fake projects, ZERO fake reviews, ZERO fake stats.
-- ==============================================================================

insert into public.site_settings (key, value) values
(
  'business',
  '{
    "name": "Meera Enterprises (Solar)",
    "shortName": "Meera Enterprises",
    "established": "24 June 2025",
    "establishedIso": "2025-06-24",
    "address": "Lakhanpur, Shahganj Road, Near Kamla Nehru School, Jaunpur, Uttar Pradesh 222001, India",
    "streetAddress": "Lakhanpur, Shahganj Road, Near Kamla Nehru School",
    "locality": "Jaunpur",
    "region": "Uttar Pradesh",
    "postalCode": "222001",
    "country": "India",
    "phone": "+91 7800559676",
    "phoneHref": "+917800559676",
    "whatsapp": "917800559676",
    "email": "meeraenterprises62jnp@gmail.com",
    "hours": "Monday–Sunday, 10:00 AM–10:00 PM",
    "hoursNote": "Site surveys and calls are scheduled during working hours."
  }'::jsonb
),
(
  'social',
  '{
    "facebook": "https://www.facebook.com/share/1EUzsJh7Lz/",
    "instagram": "https://www.instagram.com/meera_solar",
    "youtube": "https://youtube.com/@meerasolar"
  }'::jsonb
),
(
  'homepage',
  '{
    "heroEyebrow": "Solar Energy Services · Jaunpur, Uttar Pradesh",
    "heroTitle": "Practical rooftop solar built for homes and businesses in Jaunpur",
    "heroDescription": "Meera Enterprises (Solar) plans, supplies, and installs on-grid, hybrid, and off-grid solar systems—along with documentation assistance for PM Surya Ghar Muft Bijli Yojana, net metering, and ongoing inverter maintenance.",
    "heroPrimaryCta": "Get free site survey",
    "heroSecondaryCta": "Explore services",
    "aboutSummary": "Established on 24 June 2025 in Lakhanpur on Shahganj Road, Meera Enterprises (Solar) helps homeowners, shops, and commercial sites across Jaunpur evaluate roof suitability, choose the right solar system architecture, and handle installation and maintenance with clear, straightforward guidance."
  }'::jsonb
),
(
  'about',
  '{
    "introTitle": "Local solar engineering and honest guidance in Jaunpur",
    "introBody": "Founded on 24 June 2025 near Kamla Nehru School on Shahganj Road in Lakhanpur, Meera Enterprises (Solar) focuses on practical rooftop solar installations for residential and commercial sites across Jaunpur district. Before recommending a system size or component mix, we look at roof orientation, shading, sanctioned load, electricity usage patterns, and grid reliability.",
    "missionTitle": "Our approach",
    "missionBody": "Solar is a long-term infrastructure decision. We aim to explain on-grid, hybrid, and off-grid options clearly—covering equipment selection, mounting safety, net-metering steps, subsidy documentation workflows, and post-installation upkeep—without inflated savings promises or hidden terms.",
    "scopeBody": "We support projects across Lakhanpur, Shahganj Road, Puranpur, Muftiganj, Badshahpur, Sarai Khawaja, Machhlishahr, Kerakat, and surrounding areas of Jaunpur district. Equipment we handle includes products from Tata Power Solar, Adani Solar, Luminous, Deye, and Eastman, selected according to system requirements and local availability."
  }'::jsonb
),
(
  'seo',
  '{
    "defaultTitle": "Meera Enterprises (Solar) | Solar Installation in Jaunpur, UP",
    "defaultDescription": "Residential and commercial solar installation, on-grid, hybrid, and off-grid systems, PM Surya Ghar documentation assistance, net metering, and inverter maintenance in Jaunpur, Uttar Pradesh.",
    "homeTitle": "Solar Installation in Jaunpur | Meera Enterprises (Solar)",
    "homeDescription": "Meera Enterprises (Solar) provides rooftop solar installation, EPC vendor services, PM Surya Ghar assistance, net metering, and inverter repair across Lakhanpur, Shahganj Road, and Jaunpur district.",
    "aboutTitle": "About Meera Enterprises (Solar) | Jaunpur, Uttar Pradesh",
    "aboutDescription": "Learn about Meera Enterprises (Solar), established 24 June 2025 in Lakhanpur, Shahganj Road, Jaunpur. Our approach to residential and commercial solar installations and local service coverage.",
    "servicesTitle": "Solar Services & Systems | Meera Enterprises (Solar) Jaunpur",
    "servicesDescription": "Explore residential, commercial, on-grid, hybrid, and off-grid solar installation, EPC vendor services, PM Surya Ghar assistance, net metering, AMC, cleaning, and inverter repair in Jaunpur.",
    "projectsTitle": "Project Gallery | Meera Enterprises (Solar) Jaunpur",
    "projectsDescription": "Completed and verified solar installation documentation from Meera Enterprises (Solar) in Jaunpur, Uttar Pradesh.",
    "contactTitle": "Contact & Free Site Survey | Meera Enterprises (Solar) Jaunpur",
    "contactDescription": "Visit Meera Enterprises (Solar) at Lakhanpur, Shahganj Road, Near Kamla Nehru School, Jaunpur 222001, or call +91 7800559676 to request a site survey."
  }'::jsonb
)
on conflict (key) do nothing;

-- 12 Core Services
insert into public.services (slug, title, category, summary, description, suitable_for, key_considerations, icon_name, display_order, is_featured, is_published) values
(
  'residential-solar-installation',
  'Residential Solar Installation',
  'installation',
  'End-to-end rooftop solar assessment, structural mounting, wiring, and commissioning tailored for homes in Jaunpur.',
  'We assess your terrace or roof structure, daytime shading, monthly electricity bills, and sanctioned meter load before proposing a residential solar system. Installation covers mounting structures, panels, inverter setup, AC/DC protection, earthing, and testing.',
  'Independent homeowners, duplexes, and multi-storey residences looking to generate electricity on an available roof.',
  array['Available shadow-free rooftop area and structural strength', 'Sanctioned electricity load and average monthly consumption', 'Choice between on-grid, hybrid, or off-grid architecture', 'Local DISCOM inspection and net-metering timelines where applicable'],
  'home', 1, true, true
),
(
  'commercial-solar-installation',
  'Commercial Solar Installation',
  'installation',
  'Rooftop solar planning and installation for shops, offices, schools, clinics, warehouses, and local businesses.',
  'Commercial premises generally consume more power during daytime operating hours, making rooftop solar practical to evaluate alongside operating load profiles. We handle site evaluation, electrical single-line planning, mounting fabrication, and safe commissioning.',
  'Retail shops, showrooms, educational institutions, hospitals, workshops, offices, and small factories.',
  array['Daytime load profile and peak demand patterns', 'Roof waterproofing, parapet clearance, and walkway access for cleaning', 'Three-phase electrical distribution and transformer capacity', 'Preventive maintenance scheduling to protect uptime'],
  'building', 2, true, true
),
(
  'on-grid-solar-systems',
  'On-Grid Solar Systems',
  'system',
  'Grid-tied solar systems without batteries that synchronize with the utility supply using bi-directional net metering.',
  'On-grid systems feed generated solar electricity directly into your premises and export surplus daytime power back to the utility grid via a net meter. Because no battery bank is required, upfront component count and ongoing battery replacement needs are lower. Note that standard on-grid inverters shut down automatically during utility outages for safety.',
  'Homes and businesses connected to a reliable utility grid looking for lower ongoing maintenance and eligibility pathways under net-metering rules.',
  array['Shuts off during power cuts (anti-islanding safety requirement)', 'Depends on utility net-metering approval and bi-directional meter installation', 'No battery storage cost or periodic battery replacement', 'Actual bill reduction depends on generation, tariff slabs, and consumption'],
  'grid', 3, true, true
),
(
  'hybrid-solar-systems',
  'Hybrid Solar Systems',
  'system',
  'Combined grid-tied solar generation with battery storage for backup power during outages plus net-metering capability.',
  'A hybrid solar system pairs solar panels with a hybrid inverter and battery bank while staying connected to the utility grid. Daytime solar powers connected loads, charges batteries, and can export surplus power where net metering is approved—while keeping selected essential circuits running when grid power drops.',
  'Properties that experience frequent or unpredictable power cuts and want both solar generation and dependable backup power.',
  array['Higher upfront investment due to battery bank and hybrid inverter', 'Requires selecting critical backup loads versus full-home load', 'Battery chemistry, warranty terms, and ambient temperature placement', 'Proper inverter configuration for grid export vs reserve charge levels'],
  'layers', 4, true, true
),
(
  'off-grid-solar-systems',
  'Off-Grid Solar Systems',
  'system',
  'Standalone solar-plus-battery installations engineered to operate independently of the utility power grid.',
  'Off-grid systems store solar energy in batteries to run connected appliances without relying on a grid connection or net meter. System sizing must account for both daily energy consumption and desired hours of backup autonomy during cloudy weather.',
  'Locations without dependable grid access, agricultural setups, remote buildings, or premises seeking independent backup power.',
  array['No grid export or net-metering dependency', 'Battery bank capacity directly governs overnight and cloudy-day runtime', 'Requires careful load auditing for motors, pumps, or air conditioning', 'Routine battery water-level checks (for flooded lead-acid) or BMS monitoring'],
  'battery', 5, true, true
),
(
  'epc-vendor-services',
  'EPC Vendor Services',
  'installation',
  'Structured engineering, procurement, and construction coordination for turnkey solar projects in and around Jaunpur.',
  'For institutional, commercial, or developer-led requirements, we coordinate site engineering, component procurement, civil/mechanical mounting, DC/AC cabling, earthing, lightning protection, and commissioning handover.',
  'Commercial building owners, institutions, builders, and project stakeholders seeking coordinated solar execution.',
  array['Clear scope definition, bill of materials, and safety specifications', 'Structural load checks and wind-resistant mounting design', 'Cable routing, earthing resistance, and protection switchgear checks', 'Handover documentation and post-commissioning maintenance plan'],
  'wrench', 6, false, true
),
(
  'pm-surya-ghar-assistance',
  'PM Surya Ghar Muft Bijli Yojana Assistance',
  'subsidy',
  'Step-by-step guidance through portal registration, feasibility steps, and documentation requirements under the scheme.',
  'We help residential applicants understand current eligibility rules, prepare required documents, track portal workflow steps, and coordinate installation details required for verification. Subsidy eligibility, portal rules, and disbursement amounts are determined strictly by the Government of India and the local DISCOM—not by Meera Enterprises.',
  'Grid-connected residential homeowners exploring rooftop solar under the PM Surya Ghar Muft Bijli Yojana.',
  array['Scheme rules, subsidy caps, and eligible component lists can change', 'Final approval and disbursement remain solely with government authorities and DISCOMs', 'Requires matching consumer name, bank details, and electricity bill records', 'Confirm current official guidelines at pmsuryaghar.gov.in before deciding'],
  'file-check', 7, true, true
),
(
  'subsidy-documentation-assistance',
  'Subsidy Documentation Assistance',
  'subsidy',
  'Organized preparation and review of application paperwork, bills, identity records, and inspection submissions.',
  'Delays in rooftop solar approvals often stem from mismatched consumer names, incomplete technical records, or unclear uploads. We assist with compiling required documents accurately before submission so applications move smoothly through official review.',
  'Residential solar customers preparing paperwork for rooftop solar subsidy applications and inspections.',
  array['Ensure electricity bill, Aadhaar/ID, and bank account details match accurately', 'Retain copies of serial numbers, invoices, and inspection photos', 'Processing timelines depend on utility and portal verification queues', 'Documentation support does not guarantee subsidy approval'],
  'clipboard', 8, false, true
),
(
  'net-metering-assistance',
  'Net-Metering Assistance',
  'subsidy',
  'Coordination support for utility feasibility checks, bi-directional meter applications, and grid synchronization steps.',
  'Connecting an on-grid or hybrid solar system to the local electricity distribution network involves utility applications, technical inspection, and bi-directional meter replacement. We assist with preparing forms and coordinating site inspection readiness.',
  'On-grid and hybrid rooftop solar owners seeking utility grid synchronization.',
  array['Sanctioned load limits relative to proposed solar system capacity', 'Proper earthing, ACDB isolation, and anti-islanding compliance before inspection', 'Meter testing and billing-cycle updates are performed by the local DISCOM', 'Approval lead times vary by utility subdivision'],
  'activity', 9, false, true
),
(
  'annual-maintenance-contracts',
  'Annual Maintenance Contracts (AMC)',
  'maintenance',
  'Scheduled preventive inspections covering modules, mounting fasteners, junction boxes, earthing, and inverter health.',
  'Consistent generation depends on catching loose connections, dust buildup, shading changes, or minor electrical faults early. Our AMC plans schedule periodic visual, mechanical, and electrical checks tailored to residential and commercial sites.',
  'Existing solar owners and commercial facilities looking for predictable preventive upkeep.',
  array['Recommended inspection frequency based on local dust and site environment', 'Includes fastener tightness, DC/AC terminal thermal/visual checks, and inverter logs', 'Helps identify performance dips before equipment faults worsen', 'Spare parts and third-party warranty claims are handled as per OEM terms'],
  'shield-check', 10, false, true
),
(
  'solar-panel-cleaning',
  'Solar Panel Cleaning',
  'maintenance',
  'Safe, non-abrasive panel cleaning service to remove dust, bird droppings, and debris from rooftop arrays.',
  'Dust accumulation in dry northern Indian seasons reduces light reaching solar cells. We clean modules using soft tools and appropriate water practices during cooler morning or evening hours to avoid thermal shock and protect panel glass coatings.',
  'Homeowners and commercial rooftops with dust buildup, nearby trees, or road-side particulate exposure.',
  array['Performed in early morning or late afternoon when glass surfaces are cool', 'Avoids harsh detergents, metal scrapers, or abrasive pads', 'Includes visual inspection for cracked glass, hot spots, or loose clamps', 'Cleaning frequency depends on local dust and rainfall patterns'],
  'droplets', 11, false, true
),
(
  'inverter-repair-maintenance',
  'Inverter Repair & Maintenance',
  'maintenance',
  'Fault diagnostics, troubleshooting, and service support for on-grid, hybrid, and off-grid solar inverters.',
  'When an inverter shows error codes, grid-voltage trips, battery charging issues, or unexpected shutdowns, accurate diagnosis prevents unnecessary component replacement. We inspect error logs, DC string voltages, AC supply quality, and wiring integrity across equipment brands we handle including Tata Power Solar, Adani Solar, Luminous, Deye, and Eastman.',
  'Solar owners experiencing fault warnings, generation drops, battery charging issues, or inverter shutdowns.',
  array['Warranty-covered faults should be coordinated with OEM service terms', 'Grid over/under-voltage trips can stem from utility supply rather than hardware failure', 'Earthing and surge-protection checks are important after lightning or storm events', 'Service availability follows working hours (Monday–Sunday, 10:00 AM–10:00 PM)'],
  'cpu', 12, true, true
)
on conflict (slug) do nothing;

-- Rewritten factual FAQs (no unverified claims, dealership badges, or guaranteed savings)
insert into public.faqs (question, answer, display_order, is_published)
select * from (
  values
    (
      'How is the cost of a solar installation calculated in Jaunpur?',
      'Solar system pricing depends on capacity (kW), system type (on-grid, hybrid, or off-grid), battery requirement, roof height and mounting structure needs, wiring distance, and chosen component brands. We provide a written, site-specific estimate after inspecting your roof and electricity bill.',
      1, true
    ),
    (
      'Which solar system type should I choose: on-grid, hybrid, or off-grid?',
      'On-grid systems fit locations with reliable electricity supply where you want grid synchronization via net metering without battery cost. Hybrid systems add battery backup for areas with frequent power cuts while keeping grid connectivity. Off-grid systems operate independently on batteries where grid power is unreliable or unavailable.',
      2, true
    ),
    (
      'Do you assist with PM Surya Ghar Muft Bijli Yojana and net-metering paperwork?',
      'Yes. We assist homeowners with understanding current eligibility requirements, preparing documentation, and coordinating net-metering inspection steps. Final eligibility, approvals, meter replacement, and any subsidy disbursement are governed solely by the Government of India and the local DISCOM.',
      3, true
    ),
    (
      'Which brands of solar panels and inverters do you handle?',
      'Depending on system design and availability, we work with equipment from Tata Power Solar, Adani Solar, Luminous, Deye, and Eastman. Specific model selections, warranties, and OEM service coverage are confirmed in your written proposal.',
      4, true
    ),
    (
      'Do you repair hybrid, on-grid, and off-grid solar inverters?',
      'Yes. We provide diagnostics, wiring and protection checks, and maintenance support for common inverter error codes, grid-voltage trips, and battery charging issues. Units still under manufacturer warranty are assessed in line with OEM warranty procedures.',
      5, true
    ),
    (
      'How long does a residential rooftop solar installation typically take?',
      'Physical mounting and electrical installation for a standard residential rooftop commonly take a few working days once materials arrive and roof readiness is confirmed. Utility net-metering approvals, inspections, and subsidy portal processing follow separate DISCOM and government timelines.',
      6, true
    ),
    (
      'Do you guarantee a specific electricity bill reduction or savings percentage?',
      'No. Actual solar generation and bill savings vary widely based on system size, roof orientation, shading, seasonal sunlight, dust levels, electricity tariff slab, and household or business usage habits. Any visual bill example on this website is strictly illustrative.',
      7, true
    ),
    (
      'What areas do you serve and what are your working hours?',
      'We are based at Lakhanpur, Shahganj Road, Near Kamla Nehru School, Jaunpur, Uttar Pradesh 222001, and serve Lakhanpur, Shahganj Road, Puranpur, Muftiganj, Badshahpur, Sarai Khawaja, Machhlishahr, Kerakat, and other areas across Jaunpur district. We operate Monday–Sunday, 10:00 AM–10:00 PM.',
      8, true
    )
) as f(question, answer, display_order, is_published)
where not exists (select 1 from public.faqs);
