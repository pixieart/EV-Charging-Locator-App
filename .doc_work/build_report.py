from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

OUT = 'EV_Charging_Locator_Complete_Implementation_Documentation.docx'

doc = Document()
sec = doc.sections[0]
sec.top_margin, sec.bottom_margin = Inches(0.9), Inches(0.8)
sec.left_margin, sec.right_margin = Inches(0.8), Inches(0.7)

styles = doc.styles
styles['Normal'].font.name = 'Times New Roman'
styles['Normal']._element.rPr.rFonts.set(qn('w:ascii'), 'Times New Roman')
styles['Normal']._element.rPr.rFonts.set(qn('w:hAnsi'), 'Times New Roman')
styles['Normal'].font.size = Pt(12)
styles['Normal'].paragraph_format.line_spacing = 1.5
styles['Normal'].paragraph_format.space_after = Pt(6)
for name, size in [('Title', 16), ('Heading 1', 14), ('Heading 2', 12), ('Heading 3', 12)]:
    st = styles[name]
    st.font.name = 'Times New Roman'
    st._element.rPr.rFonts.set(qn('w:ascii'), 'Times New Roman')
    st._element.rPr.rFonts.set(qn('w:hAnsi'), 'Times New Roman')
    st.font.size = Pt(size)
    st.font.color.rgb = RGBColor(0, 0, 0)
    st.font.bold = True
    st.paragraph_format.space_before = Pt(12)
    st.paragraph_format.space_after = Pt(6)

def shade(cell, color='F2F2F2'):
    tcPr = cell._tc.get_or_add_tcPr(); shd = OxmlElement('w:shd'); shd.set(qn('w:fill'), color); tcPr.append(shd)

def borders(table):
    tblPr = table._tbl.tblPr
    el = OxmlElement('w:tblBorders')
    for edge in ('top','left','bottom','right','insideH','insideV'):
        tag = OxmlElement('w:'+edge); tag.set(qn('w:val'),'single'); tag.set(qn('w:sz'),'4'); tag.set(qn('w:color'),'D9D9D9'); el.append(tag)
    tblPr.append(el)

def mark_header(row):
    trPr = row._tr.get_or_add_trPr()
    header = OxmlElement('w:tblHeader')
    header.set(qn('w:val'), 'true')
    trPr.append(header)

def page_number(paragraph):
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = paragraph.add_run('Page ')
    fld = OxmlElement('w:fldSimple'); fld.set(qn('w:instr'), 'PAGE'); run._r.addnext(fld)

footer = sec.footer.paragraphs[0]
page_number(footer)

def p(text='', align=None, bold_prefix=None):
    x = doc.add_paragraph()
    if align is not None: x.alignment = align
    if bold_prefix and text.startswith(bold_prefix):
        x.add_run(bold_prefix).bold = True; x.add_run(text[len(bold_prefix):])
    else: x.add_run(text)
    return x

def title(text):
    x = doc.add_paragraph(style='Title'); x.alignment = WD_ALIGN_PARAGRAPH.CENTER; x.add_run(text); return x

def h1(text):
    x=doc.add_paragraph(style='Heading 1'); x.alignment=WD_ALIGN_PARAGRAPH.CENTER; x.add_run(text); return x

def h2(text): return doc.add_paragraph(text, style='Heading 2')
def h3(text): return doc.add_paragraph(text, style='Heading 3')
def bullet(text): return doc.add_paragraph(text, style='List Bullet')

def table(headers, rows, widths=None):
    t=doc.add_table(rows=1, cols=len(headers)); t.alignment=WD_TABLE_ALIGNMENT.CENTER; t.style='Table Grid'; borders(t)
    mark_header(t.rows[0])
    for i, head in enumerate(headers):
        cell=t.rows[0].cells[i]; cell.text=head; shade(cell,'D9EAD3'); cell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
        for run in cell.paragraphs[0].runs: run.bold=True
    for row in rows:
        cells=t.add_row().cells
        for i, value in enumerate(row):
            cells[i].text=str(value); cells[i].vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
            for para in cells[i].paragraphs: para.paragraph_format.space_after=Pt(2); para.paragraph_format.line_spacing=1.0
    if widths:
        for row in t.rows:
            for i,w in enumerate(widths): row.cells[i].width=Inches(w)
    doc.add_paragraph()
    return t

def figure_slot(number, caption, instructions):
    t=doc.add_table(rows=1, cols=1); t.alignment=WD_TABLE_ALIGNMENT.CENTER; borders(t)
    mark_header(t.rows[0])
    c=t.cell(0,0); shade(c,'F7F7F7'); c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
    q=c.paragraphs[0]; q.alignment=WD_ALIGN_PARAGRAPH.CENTER
    r=q.add_run('IMAGE / DIAGRAM PLACEHOLDER\n'); r.bold=True
    q.add_run(instructions)
    cap=doc.add_paragraph(); cap.alignment=WD_ALIGN_PARAGRAPH.CENTER
    cap.add_run(f'Figure {number}: {caption}').italic=True

def diagram_figure(number, caption, image_path):
    par = doc.add_paragraph()
    par.alignment = WD_ALIGN_PARAGRAPH.CENTER
    inline = par.add_run().add_picture(image_path, width=Inches(6.65))
    inline._inline.docPr.set('descr', caption)
    inline._inline.docPr.set('title', f'Figure {number}')
    cap = doc.add_paragraph()
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cap.add_run(f'Figure {number}: {caption}').italic=True

def chapter_break(): doc.add_page_break()

# Cover page
for line in ['JOMO KENYATTA UNIVERSITY OF AGRICULTURE AND TECHNOLOGY', 'SCHOOL OF COMPUTING AND INFORMATION TECHNOLOGY', 'BACHELOR OF SCIENCE IN INFORMATION TECHNOLOGY']:
    p(line, WD_ALIGN_PARAGRAPH.CENTER)
p('\n\n')
title('ELECTRIC VEHICLE CHARGING LOCATOR APP')
p('\n')
p('LAURA OKARI MIGOSI', WD_ALIGN_PARAGRAPH.CENTER)
p('SCT221-C004-0768/2022', WD_ALIGN_PARAGRAPH.CENTER)
p('\n')
p('A project implementation report submitted in partial fulfillment of the requirements for the award of the degree of Bachelor of Science in Information Technology at Jomo Kenyatta University of Agriculture and Technology.', WD_ALIGN_PARAGRAPH.CENTER)
p('\n')
p('SUPERVISOR: DR. JUDY GATERI', WD_ALIGN_PARAGRAPH.CENTER)
p('\n\n2026', WD_ALIGN_PARAGRAPH.CENTER)
chapter_break()

h1('DECLARATION')
p('I declare that this implementation report is my original work and has not been submitted for the award of a degree in any other university. All material obtained from other sources has been acknowledged in the references.')
p('\nName: ________________________________    Signature: ________________________________    Date: __________________')
p('\nThis report is submitted for examination with the approval of the university supervisor.')
p('\nSupervisor: ___________________________    Signature: ________________________________    Date: __________________')
chapter_break()
h1('ACKNOWLEDGEMENT')
p('I sincerely thank my supervisor, Dr. Judy Gateri, for her guidance throughout the proposal, design and implementation stages of this project. I also appreciate the School of Computing and Information Technology, my family, friends and colleagues for their support and encouragement.')
chapter_break()
h1('DEDICATION')
p('This work is dedicated to electric vehicle drivers and sustainable-mobility advocates in Kenya, and to my family for their continued encouragement.')
chapter_break()
h1('LIST OF FIGURES')
for s in ['Figure 1: Proposed system architecture', 'Figure 2: Context data flow diagram', 'Figure 3: Driver use case diagram', 'Figure 4: Entity relationship diagram', 'Figure 5: Home map interface', 'Figure 6: Booking interface', 'Figure 7: Payment confirmation interface', 'Figure 8: Route guidance interface', 'Figure 9: Administrator console']:
    p(s)
chapter_break()
h1('LIST OF TABLES')
for s in ['Table 1: Functional requirements', 'Table 2: Non-functional requirements', 'Table 3: Use case descriptions', 'Table 4: Database entities and key fields', 'Table 5: API endpoints', 'Table 6: Test cases and results', 'Table 7: Development tools', 'Table 8: Project budget', 'Table 9: Project schedule']:
    p(s)
chapter_break()
h1('LIST OF ABBREVIATIONS')
table(['Abbreviation','Meaning'], [
    ('API','Application Programming Interface'), ('EV','Electric Vehicle'), ('GPS','Global Positioning System'), ('JWT','JSON Web Token'), ('KES','Kenya Shilling'), ('M-Pesa','Mobile money service'), ('OSRM','Open Source Routing Machine'), ('SQL','Structured Query Language'), ('UI','User Interface'), ('UX','User Experience')], [1.4,5.5])
chapter_break()
h1('ABSTRACT')
p('This project implemented an Electric Vehicle Charging Locator App for the Kenyan context. The application addresses fragmented charging-station information through an authenticated responsive web interface for locating stations, reserving time slots, making a simulated M-Pesa payment or wallet payment, changing a future booking and receiving route guidance. The frontend uses React Native and Expo libraries and was adapted for responsive browser screen sizes, while the server uses Node.js, Express and SQLite. The database persists users, vehicles, stations, bookings, payments and wallet transactions. A simulated academic station network of 25 stations is seeded across Nairobi, Mombasa, Kisumu, Nakuru, Eldoret, Thika and Naivasha. The system caches the station list locally so that previously retrieved station information remains viewable when the network is unavailable. Route ranking is a prototype heuristic based on distance, charger price, availability, battery level and traffic input; it is not a live navigation or traffic service. Automated API tests and scenario-based interface tests were used to verify key workflows. The deliverable demonstrates an end-to-end academic prototype rather than a production charging-network platform: station data, payments, refunds and route recommendations are simulated, while road geometry is requested from the public OSRM service when available.')
chapter_break()
h1('TABLE OF CONTENTS')
for s in ['Declaration','Acknowledgement','Dedication','List of Figures','List of Tables','List of Abbreviations','Abstract','Chapter One: Introduction','Chapter Two: Literature Review','Chapter Three: Methodology','Chapter Four: System Analysis','Chapter Five: System Design','Chapter Six: System Implementation','Chapter Seven: Conclusion and Recommendation','References','Appendices']:
    p(s)

chapter_break(); h1('CHAPTER ONE: INTRODUCTION')
h2('1.1 Background of the Study')
p('Electric vehicle adoption depends not only on vehicles and chargers but also on drivers being able to identify a suitable charger before their battery becomes critically low. The project proposal identified a Kenyan need for locally understandable station information, mobile-money-oriented workflows and tolerance for intermittent connectivity. The implemented prototype concentrates on these practical driver activities: finding a station, comparing its basic attributes, reserving a charging window, recording a simulated payment and returning to the map for directions.')
h2('1.2 Problem Statement')
p('Charging-station information may be scattered across provider websites and informal channels. A driver therefore lacks one responsive web workflow for viewing station details, booking a slot and progressing to payment and navigation. Global applications can be useful, but a prototype intended for Kenya must demonstrate local payment language, support for unreliable connectivity and a clear distinction between current data and cached data.')
h2('1.3 Research Questions')
for s in ['What information does an EV driver need in order to identify a suitable charging station?', 'How can a responsive web interface support station discovery, booking and a locally understandable simulated-payment workflow?', 'How can previously retrieved station information remain visible during loss of connectivity without falsely confirming transactions?', 'What database and validation controls are required to prevent duplicate accounts, invalid vehicle bookings and conflicting reservations?', 'How can transparent route ranking and a simple predictive demonstration assist station selection without claiming live traffic intelligence?']: bullet(s)
h2('1.4 Objectives')
h3('1.4.1 General Objective')
p('To design and implement a responsive web application that enables EV drivers to locate, book and make a simulated payment for charging services.')
h3('1.4.2 Specific Objectives')
for s in ['Provide a searchable map-based view of a simulated Kenyan charging-station network.', 'Allow authenticated drivers to register vehicles and reserve station time slots.', 'Provide simulated M-Pesa and wallet payment workflows linked to a booking.', 'Allow a driver to change a future paid booking and receive a simulated wallet refund for reuse.', 'Provide offline access to previously retrieved station data.', 'Rank available stations for a route suggestion using distance, price, availability, battery level and traffic inputs.', 'Test the core application workflows using automated API and scenario-based tests.']: bullet(s)
h2('1.5 Scope')
p('The scope is an academic prototype. It includes responsive web views built with React Native/Expo libraries, a browser map, an Express API, an SQLite database, an administrator console and a static simulated dataset. It does not integrate with live charge-point operators, Safaricom M-Pesa, real-time station telemetry or a production-grade traffic platform. The public OSRM endpoint is used only to request optional road geometry for map display.')
h2('1.6 Significance of the Study')
p('The project provides a demonstrable foundation for a locally adapted EV service. It makes the proposed workflow concrete while preserving an honest boundary between implemented application behavior and integrations that would require commercial providers, agreements and operational data.')
h2('1.7 Limitations')
p('The application is a prototype, so its station network, open-slot values, prices, payment receipts and wallet credits are simulated. It has no direct link to physical chargers, commercial payment rails, verified provider data or a live traffic platform. Route geometry is requested from a public external OSRM service when available; that service is outside the project’s operational control. The web interface is responsive, but this report does not claim a deployed native mobile application. These limits keep the claims of the study consistent with what was actually built and tested.')

chapter_break(); h1('CHAPTER TWO: LITERATURE REVIEW')
h2('2.1 Electric Vehicle Charging Information Systems')
p('EV charging applications commonly combine station discovery, connector and price information, booking, payment and navigation. Their value is reduced when data is incomplete or a driver cannot determine whether a station is suitable for a vehicle. The International Energy Agency identifies charging availability as a material part of the transition to electric mobility [1].')
h2('2.2 Station Data Quality and Interoperability')
p('A locator is only useful when drivers can understand whether a station is geographically accessible, compatible with their vehicle and likely to be usable. The minimum data model therefore includes a stable station identifier, name, address, city, latitude, longitude, connector type, price per kWh and available-slot count. In a production service, this data would need provenance, verification timestamps and an update process with charging-network providers. The project’s static dataset represents this data structure without claiming that its values are live.')
h2('2.3 Offline First Responsive Web Design')
p('Offline-first design preserves access to useful information when a connection is unavailable. In this project, station data retrieved successfully from the API is retained in platform storage. When the station request fails, the home screen renders that cache and explicitly states that the information is saved/offline. Booking and payment are not claimed to work offline because both actions require a server response.')
h2('2.4 Booking and Payment Workflow Design')
p('A reservation system must distinguish a user interface request from an accepted reservation. For that reason, the backend revalidates the station, vehicle ownership, date and overlap conditions before creating a booking. The payment feature is intentionally a simulated workflow: it records the method, amount, status and encrypted receipt payload but does not contact M-Pesa. The wallet extension demonstrates a controlled refund ledger: a cancelled future paid booking creates a positive credit, and a wallet payment creates a negative debit. This design supports the rebooking scenario while keeping the financial claim limited to a demonstration.')
h2('2.5 Security and Privacy')
p('The implementation protects API routes with signed JSON Web Tokens. Passwords are salted and hashed using Node.js scrypt before storage. The server records a payment payload encrypted with AES-256-GCM before returning an encoded receipt payload. These measures are appropriate prototype controls, but production deployment would require secret management, key rotation, transport security configuration, audit logging, privacy impact assessment and compliance procedures under the Kenya Data Protection Act [2].')
h2('2.6 Route Optimisation and Explainable Recommendations')
p('A route recommendation may be produced by a transparent heuristic or by a learned predictive model. This project uses both in limited form. The normal station ranking is heuristic: stations with no availability are removed, then remaining stations are ranked by distance, price, destination proximity and battery penalty. The optional model is supervised multiple linear regression trained by gradient descent from supplied samples. It estimates ETA and optionally cost; it does not learn from a large real-world EV dataset, persist after restart or replace navigation safety decisions. The transparent heuristic is therefore the principal operational recommendation method.')
h2('2.7 Related Systems and Research Gap')
p('The gap addressed is not a claim that this prototype provides live nationwide infrastructure data. Rather, it demonstrates a coherent local workflow around a controlled station dataset and identifies the interfaces required for future connection to station operators, mobile-money providers and verified data services.')
h2('2.8 Chapter Summary')
p('The review identifies the need for usable station data, reliable booking rules, locally understandable payment flows, resilient information access and security controls. It also establishes the boundary between the implemented prototype and a production platform. These concepts guide the methodology and design described in the following chapters.')

chapter_break(); h1('CHAPTER THREE: METHODOLOGY')
h2('3.1 Development Approach')
p('An iterative prototype-development approach was used. Requirements were translated into screens, API routes, persistence rules and test cases. Each workflow was implemented in small increments: authentication and vehicles; station retrieval and map display; booking; payment; route suggestions; then administrative review and tests.')
h2('3.2 Requirements Elicitation and Modelling')
p('The requirements were derived from the stated driver journey: create an account, register a vehicle, view stations, choose a suitable station, reserve a time, make a simulated payment and obtain directions. Each journey step was mapped to a frontend view, an API endpoint and, where necessary, a database entity. This traceability made it possible to test a complete path rather than isolated screens. The main actors are driver, administrator and the optional external routing service.')
h2('3.3 Data Collection and Preparation')
p('The system uses a simulated academic dataset rather than collecting live station records. The seed file defines 25 named stations with identifiers, addresses, city labels, latitude, longitude, open-slot counts, connector type and price per kWh. Each record is marked as simulated academic data and demo operational. This labeling is important so the prototype does not misrepresent synthetic data as live infrastructure.')
h2('3.4 Design and Implementation Procedure')
p('The implementation began with SQLite schema and seed data, followed by repository functions that isolate SQL access. Express routes were then added with JWT authentication, input normalization and validation. The responsive frontend was built around a navigation stack and reusable API functions. Map components were separated by web/native implementation so that the active browser build can use Leaflet. Finally, automated server tests and manual user-flow scenarios were used to verify the result.')
h2('3.5 Testing Method')
p('Testing combined backend automated tests with documented scenario tests. The API tests verify request validation, authentication, duplicate constraints, booking conflicts, payment payload handling, role authorization and route responses. The scenario guide verifies the complete user flow in the responsive web interface and web administrator console.')
h2('3.6 Evaluation Criteria')
p('Evaluation focused on functional correctness, integrity, usability and honest scope. Functional correctness means that valid workflows complete and invalid requests receive understandable errors. Integrity means that database constraints and server-side checks prevent duplicate identity data and conflicting reservations. Usability means the driver can move from map to booking to payment with clear feedback. Honest scope means the application labels cached, simulated and external-service behavior rather than presenting it as live operational data.')
h2('3.7 Ethical Considerations')
p('The demonstration accounts and station records are synthetic. The report does not claim to process real payment transfers, hold real wallet funds or retain real driver location histories. Wallet credit represents a refunded simulated payment only. A production version should collect only necessary data, inform users about location use, obtain appropriate consent and apply data-retention and access-control policies.')

chapter_break(); h1('CHAPTER FOUR: SYSTEM ANALYSIS')
h2('4.1 Existing and Proposed System')
p('The proposed system centralizes a driver workflow that otherwise may require separate information sources. A driver creates an account, registers a vehicle, retrieves the available station dataset, selects a station, reserves a time and submits a simulated payment. An administrator can review registered users and aggregated activity through a protected web console.')
h2('4.2 Feasibility Analysis')
table(['Feasibility area','Assessment'], [('Technical','The selected stack is feasible for a prototype: Expo/React Native Web provides responsive views; Express supplies REST endpoints; SQLite supplies local persistent storage; Leaflet supplies browser maps.'), ('Operational','The workflow matches a driver’s practical need to compare stations, reserve a slot and retain a clear record of the booking. The interface includes error and offline feedback.'), ('Economic','Open-source technologies and a local SQLite database keep prototype cost low. Commercial payment, provider-data and hosting services are deliberately deferred.'), ('Legal and ethical','The demo uses synthetic accounts and station data. Production use would require data-protection controls, provider agreements and secure payment compliance.')], [1.55,5.25])
h2('4.3 Functional Requirements')
table(['ID','Requirement','Implementation evidence'], [
('FR1','Register and authenticate drivers','POST /api/auth/register and POST /api/auth/login; JWT returned on success.'),
('FR2','Manage vehicles','Vehicles are created at registration or through POST /api/auth/vehicles; the registration input uses a stable UI key so normal multi-character entry is not interrupted.'),
('FR3','View stations on a map','Authenticated GET /api/stations supplies the responsive web map and booking view.'),
('FR4','Cache station information','Client saves a valid station response and displays it if the API request fails.'),
('FR5','Create a booking','POST /api/bookings validates station, vehicle and time, then persists the reservation.'),
('FR6','Record a payment','POST /api/payments stores a simulated M-Pesa or wallet payment and encrypted payload.'),
('FR7','Change booking and refund','POST /api/bookings/:id/cancel cancels a future booking, credits an associated paid amount to the wallet and permits reuse.'),
('FR7','Suggest a route','POST /api/route-optimization ranks suitable stations; optional OSRM geometry is drawn on the map.'),
('FR8','Review activity as admin','Protected /api/admin/users and /api/admin/stations support the administrator console.')], [0.55,2.0,4.25])
h2('4.4 Non Functional Requirements')
table(['Category','Requirement'], [
('Security','Protected APIs require a valid JWT; administrator APIs additionally require the admin role.'), ('Integrity','SQLite unique constraints prevent duplicate email, phone number and vehicle registration; a vehicle may have one reservation per day.'), ('Usability','The driver follows a short map-to-booking-to-payment sequence with clear confirmation and error feedback.'), ('Availability','The station cache preserves viewing of last-known station data while offline.'), ('Maintainability','Frontend screens, API helpers, repository methods and seed data are separated into modules.'), ('Performance','SQLite supports the modest controlled dataset used in the academic prototype.')], [1.4,5.4])
h2('4.5 Use Case Descriptions')
table(['Actor','Use cases'], [('Driver','Register, sign in, add vehicle, view stations, select station, create booking, make simulated payment, request directions.'), ('Administrator','Sign in using an administrator account, review registered users, activity counts and station dataset.'), ('External route service','Optionally supplies road route geometry for map drawing when connectivity is available.')], [1.5,5.3])
h2('4.6 Detailed Use Case Narratives')
table(['Use case','Precondition','Main success flow','Exception handling'], [('Register driver','Visitor is on registration view.','User enters valid name, email, phone, password and at least one vehicle; server hashes password, creates account and returns JWT.','Duplicate email, phone, username or vehicle registration returns a conflict message.'), ('Reserve station','Driver is authenticated and has a registered vehicle.','Driver chooses station, time and vehicle; server validates all fields and writes booking.','Invalid time, unregistered vehicle, daily vehicle rule or station overlap returns a clear error; overlap returns a suggested later time.'), ('Pay or use wallet','Driver has an active booking.','Driver selects simulated M-Pesa or Wallet; payment record is saved and receipt returned.','Wallet payment is rejected when balance is insufficient; M-Pesa input requires a valid phone format.'), ('Change booking','Driver has a future booking.','Driver cancels; succeeded simulated payment is marked refunded; positive wallet transaction is written; booking is removed.','Past/current booking cancellation is rejected; a booking without payment is cancelled without wallet credit.')], [1.3,1.5,2.85,1.7])
diagram_figure(1, 'Proposed system architecture', '.doc_work/diagrams/figure1_architecture.png')
diagram_figure(2, 'Context data flow diagram', '.doc_work/diagrams/figure2_context_dfd.png')

chapter_break(); h1('CHAPTER FIVE: SYSTEM DESIGN')
h2('5.1 Architectural Design')
p('The solution uses a three-part client-server architecture. The responsive browser frontend, implemented with React Native/Expo libraries, manages views, requests, storage and map presentation. The Node.js/Express server validates requests, authenticates users and applies business rules. SQLite provides persistent storage. The administrator console is served by the same backend and protected by the role within the JWT.')
h2('5.2 Module Design')
table(['Module','Responsibility','Main files'], [('Presentation layer','Renders responsive user views, forms, map controls and feedback.','frontend/App.js and frontend/src/screens/'), ('Client service layer','Sends API requests and manages browser/session storage and cache decisions.','frontend/src/api.js, storage.js and cacheLogic.js'), ('Map layer','Renders station markers and optional route line.','HomeMap.web.js and RouteMap.web.js'), ('Application layer','Authenticates requests, validates data, applies booking/payment/wallet rules and creates route suggestions.','backend/src/app.js'), ('Data access layer','Executes reusable database queries and maps records into API objects.','backend/src/repository.js'), ('Data layer','Creates schema, constraints, indexes and seeded data.','backend/src/db.js, seedStations.js and seedAccounts.js')], [1.35,3.25,2.75])
h2('5.3 Database Design')
p('The relational model contains users, vehicles, stations, bookings, payments and wallet transactions. A user can own multiple vehicles and create multiple bookings, payment records and wallet transactions. A booking references a station and records a selected vehicle. Payments optionally reference a booking. Wallet transactions record a positive refund credit or a negative wallet-payment debit; the wallet balance is calculated as their sum. Foreign keys are enabled in SQLite.')
table(['Entity','Selected fields','Key rules'], [
('users','id, full_name, email, phone_number, password_hash, role, created_at','email and phone_number are unique; role is driver or admin.'),
('vehicles','id, user_id, type, registration, created_at','registration is unique; user_id references users.'),
('stations','id, name, address, city, latitude, longitude, available_slots, connector_type, price_per_kwh','Seeded simulated academic dataset.'),
('bookings','id, user_id, station_id, vehicle_registration, slot_time, reservation_day','one reservation per vehicle per day; index supports station/day lookup.'),
('payments','id, user_id, booking_id, amount, method, phone_number, status, encrypted_payload','Payment is simulated; status changes from succeeded to refunded when eligible.'),
('wallet_transactions','id, user_id, booking_id, payment_id, amount, type, created_at','Positive refund credit or negative wallet-payment debit; no real funds are stored.')], [1.1,3.3,2.4])
diagram_figure(3, 'Driver and administrator use case diagram', '.doc_work/diagrams/figure3_use_case.png')
diagram_figure(4, 'Entity relationship diagram', '.doc_work/diagrams/figure4_erd.png')
h2('5.4 Database Integrity and Wallet Accounting')
p('Database integrity is enforced at two levels. The API performs friendly validation and returns explanatory messages. SQLite remains the authoritative safety net through unique constraints, foreign keys and an index for station/day booking checks. This prevents a client-side change from bypassing the intended rules. Wallet balance is not an editable user field; it is calculated as the sum of wallet transaction amounts. A refund records a positive amount and a wallet payment records a negative amount, creating a simple auditable ledger for the simulated flow.')
table(['Control','Implementation','Purpose'], [('Unique identity fields','Unique email, phone number, full name index and vehicle registration.','Avoids duplicate identity or vehicle records.'), ('Booking rule','UNIQUE(vehicle_registration, reservation_day).','Allows only one booking for a vehicle on a day.'), ('Conflict check','Server compares requested slot time to station bookings and blocks times less than one hour apart.','Avoids overlapping use of a simulated station slot.'), ('Foreign keys','Vehicle/booking/wallet user references and booking station reference.','Protects relationship consistency.'), ('Database transaction','Refund/payment actions group linked writes.','Prevents partial financial-demo state.')], [1.35,3.7,2.3])
h2('5.5 API Design')
table(['Method','Endpoint','Purpose'], [
('GET','/health','Return service health status.'), ('POST','/api/auth/register','Create a driver with at least one vehicle.'), ('POST','/api/auth/login','Authenticate and return a JWT.'), ('GET','/api/auth/me','Return authenticated user profile and vehicles.'), ('POST','/api/auth/vehicles','Add a vehicle for the signed-in driver.'), ('GET','/api/stations','Return the simulated station network.'), ('GET/POST','/api/bookings','List future bookings or create a reservation.'), ('POST','/api/bookings/:id/cancel','Cancel a future booking and issue eligible simulated wallet credit.'), ('GET','/api/wallet','Return wallet balance and transaction history.'), ('POST','/api/payments','Record a simulated M-Pesa or wallet payment.'), ('POST','/api/route-optimization','Rank candidate stations and return a suggestion.'), ('POST','/api/ai-route/train and /predict','Train/predict an in-memory demonstration linear model.'), ('GET','/api/admin/users and /api/admin/stations','Administrator-only review endpoints.')], [0.75,2.2,3.85])
h2('5.6 Security Design')
p('The security design is appropriate for a local prototype but is not a complete production security program. Passwords are transformed with the scrypt key-derivation function using a random salt. The server signs a JWT containing the email and role and requires it as a Bearer token for protected routes. The role claim is checked again for administration endpoints. Payment payload content is encrypted with AES-256-GCM before it is stored and returned as a base64 value. Helmet provides security-related HTTP headers and CORS allows the frontend to communicate with the server during local development. In production, secrets must be stored outside source code, traffic must use HTTPS, logs and monitoring must be added, and the encryption-key lifecycle must be managed.')
h2('5.7 Route Recommendation Design')
p('The ranking mechanism first filters stations with zero available slots. It then calculates driver-to-station and station-to-destination distances using the Haversine formula. For each candidate it computes a transparent score from charging price, two distance components and a battery penalty when the battery is below 30%. The lowest score is ranked first. This is an explainable heuristic: the code can state why a station is preferred. It is not a claim of optimal navigation in real traffic.')
p('The application also contains an optional supervised machine-learning demonstration. It trains a multiple linear regression model by gradient descent using input features distanceKm, batteryLevel and trafficLevel with known target values etaMinutes and, optionally, estimatedCost. The learned weights exist only in memory and disappear on restart. Unless training samples have been supplied, the interface uses default ETA and cost formulas. The main working recommendation is therefore the transparent heuristic, while the model demonstrates a limited predictive extension.')

chapter_break(); h1('CHAPTER SIX: SYSTEM IMPLEMENTATION')
h2('6.1 Development Tools')
table(['Layer','Technology','Role'], [('Responsive web frontend','React Native, Expo, React Navigation, React Native Web','Responsive browser views and navigation.'), ('Maps','Leaflet web map component','Station markers and route line display in the browser.'), ('Backend','Node.js, Express, CORS, Helmet','REST API, validation and HTTP security headers.'), ('Persistence','SQLite through better-sqlite3','Local relational database and constraints.'), ('Security','jsonwebtoken, Node crypto, browser session/local storage','JWT authorization, password hashing, encrypted payment payload, session and cache storage.'), ('Testing','Node test runner, Supertest','Backend API tests.'), ('Routing','Public OSRM route service','Optional road geometry only.')], [1.25,2.3,3.25])
h2('6.2 Responsive Web Interface Implementation')
p('The responsive web interface includes Login, Register, Vehicles, Home, Booking and Payments views. The home view displays station markers, city filtering, a selected-station panel, current booking information and an offline status when cached data is used. For a future booking, the driver can select Change booking and refund to wallet; the system cancels the booking and makes any associated simulated payment available as wallet credit. The booking view obtains stations from the API, preselects a map-selected station when supplied and submits the selected vehicle and time. Vehicle registration fields use stable component keys, uppercase input and disabled autocorrect so the user can type a full registration naturally. The payment view offers simulated M-Pesa and EV Wallet choices, shows the available wallet balance and prominently states that no money will be transferred. Layout and component sizing are adapted for different browser screen sizes; this report does not claim a deployed or tested mobile application.')
figure_slot(5, 'Home map interface', 'Insert a screenshot of the signed-in Home screen. It should visibly show map markers, station availability summary, city/location filter and the Book a slot action. If showing an offline state, ensure the saved/offline label is visible and do not show live availability claims.')
figure_slot(6, 'Booking interface', 'Insert a screenshot of the Booking screen after a station has been selected. Capture the station selector, vehicle selector, date/time input and booking confirmation/error feedback. Use only demo driver and synthetic station data.')
figure_slot(7, 'Wallet payment and refund interface', 'Insert two related screenshots or one combined figure: first, the Home booking card with Change booking and refund to wallet; second, the Payments view showing EV Wallet with its available balance. The screenshot must state that funds are simulated and no money will be transferred.')
figure_slot(8, 'Route guidance interface', 'Insert a screenshot of the Home map after payment, with a driver origin, booked destination, highlighted route and route-suggestion card. The caption or visible text should make clear that road geometry depends on OSRM availability and ranking is a prototype suggestion.')
h2('6.3 User Workflow Implementation')
table(['Workflow','Frontend action','Backend/data action','User feedback'], [('Registration','Register view collects identity and first vehicle.','Normalizes input, hashes password, creates user and vehicles.','Validation messages for format and duplicates; successful login session.'), ('Station discovery','Home loads station list and renders map markers and filter.','GET /api/stations returns seed or persisted station data.','Availability summary and explicit offline/cache state where appropriate.'), ('Booking','Booking view searches stations and selects time/vehicle.','POST /api/bookings applies ownership, day and overlap rules.','Confirmation, conflict message or suggested alternative time.'), ('Payment','Payments view selects simulated M-Pesa or wallet.','POST /api/payments stores succeeded demo payment or wallet debit.','Receipt ID, amount, status and wallet balance.'), ('Refund and rebook','Home cancellation control removes future booking.','Refunds associated demo payment and adds wallet credit inside transaction.','Message shows refund outcome and wallet balance.'), ('Directions','Home obtains location or manual starting point.','Route ranking API suggests stations; OSRM may return road geometry.','Route line when available and clear fallback when it is not.')], [1.25,2.2,2.55,1.5])
h2('6.4 Backend Implementation')
p('The Express app applies JSON parsing, CORS and Helmet middleware. Registration normalizes user details and validates a minimum eight-character password, a valid email, a phone number and at least one supported vehicle. Login issues an eight-hour JWT with the user role. Authenticated endpoints verify the bearer token, while administrator endpoints additionally check the role claim.')
p('SQLite is initialized on startup. The station table is seeded only when empty. Booking creation verifies the requested station and vehicle, rejects invalid or duplicate vehicle/day reservations and checks for an overlapping one-hour booking at the station. Payment creation stores a payment record with status succeeded in the demonstration flow and returns a base64-encoded AES-GCM encrypted payload. Cancelling a future booking changes an associated succeeded payment to refunded, creates a positive wallet refund transaction and removes the booking. A wallet payment creates a negative wallet transaction only when the balance is sufficient.')
h2('6.5 Offline Cache and Route Logic')
p('The client stores the token in session-appropriate storage and stores station cache data locally. The cache resolver prefers a usable remote station list; otherwise it returns a valid parsed cache and flags the result as offline. Route ranking computes geographic distance with the Haversine formula and considers availability, price, battery level and traffic. A small in-memory linear-model demonstration can be trained through typed sample data to estimate time and, when supplied, cost. Neither model persists across a server restart.')
figure_slot(9, 'Administrator console', 'Insert a browser screenshot of the protected administrator console after demo administrator login. Show the table columns for user contact details, role, vehicles, bookings, payments and total paid. Mask or use only seeded demo contact details.')
h2('6.6 Test Strategy and Results')
table(['Test ID','Scenario','Expected result','Result'], [
('T1','Register a valid driver and vehicle','Account is created and token returned.','Pass - covered by API tests.'), ('T2','Enter a multi-character vehicle registration','Field remains focused while normal uppercase text is entered.','Pass - stable UI key implemented.'), ('T3','Fetch stations while online','25 seeded simulated stations are returned and cached.','Pass - documented scenario.'), ('T4','Fetch stations with API unavailable after cache exists','Saved station markers are shown with offline label.','Pass - documented scenario.'), ('T5','Create booking for valid vehicle/time','Booking ID and station name are returned.','Pass - covered by API tests.'), ('T6','Create conflicting booking','Conflict/error and alternative time behavior are returned.','Pass - covered by API tests.'), ('T7','Submit payment','Confirmed simulated payment and encrypted payload are returned.','Pass - covered by API tests.'), ('T8','Cancel a paid future booking','Booking is removed; payment is marked refunded and wallet credit is created.','Pass - covered by API tests.'), ('T9','Use wallet for replacement booking','Wallet balance is debited only when sufficient.','Pass - covered by API tests.'), ('T10','Access admin endpoint as driver','HTTP 403 response is returned.','Pass - covered by API tests.'), ('T11','Request route suggestion','Available station recommendation, time and cost values are returned.','Pass - documented scenario.')], [0.55,2.2,2.6,1.3])
h2('6.7 Screenshot Evidence Checklist')
table(['Figure','Where to capture it','What must be visible','Why it supports the report'], [('Figure 5','Signed-in Home page.','Station markers, selected city, availability count and Book a slot action.','Proves station discovery and responsive map interface.'), ('Figure 6','Booking view after selecting a station.','Station name, registered vehicle, time input and confirmation/error response.','Proves booking workflow and validation.'), ('Figure 7','Two screenshots combined or side by side.','Home change-booking/refund control and Payments view EV Wallet balance.','Proves simulated refund and reuse of wallet credit.'), ('Figure 8','Home after payment/directions.','Origin, selected destination, route line or route card, ETA/cost information.','Proves route ranking and optional routing integration.'), ('Figure 9','Admin console as admin.','User activity, vehicles, booking/payment counts and station summary.','Proves role-protected administration and reporting.')], [0.75,1.5,2.95,2.2])
h2('6.8 Limitations and Maintenance')
p('The implementation intentionally uses simulated infrastructure and payment data. The administrator console currently provides read-only review of the controlled station dataset; it does not provide station creation, editing, deactivation or provider verification. A production deployment would need verified station-provider feeds, live capacity information, commercial mobile-money integration, secure secret storage, monitoring, backup and recovery, accessibility testing, device testing, terms of use and data-governance procedures. The external OSRM endpoint is not controlled by this project and may be unavailable; the application must therefore handle route-geometry failure without invalidating the local station workflow.')

chapter_break(); h1('CHAPTER SEVEN: CONCLUSION AND RECOMMENDATION')
h2('7.1 Conclusion')
p('The Electric Vehicle Charging Locator App was implemented as an end-to-end academic prototype. It delivers the main journey from authenticated station discovery through vehicle selection, booking, simulated payment and route guidance. The backend persists the principal records in SQLite and enforces practical integrity constraints. The client also demonstrates an offline-friendly station-viewing experience. The system meets the project objective at prototype level while accurately distinguishing simulation from live EV charging, payment and navigation services.')
h2('7.2 Recommendations')
for s in ['Add an administrator station-management module that allows authorized administrators to add, edit and deactivate station records as charging infrastructure expands. The module should record each station data source and last-updated date so users can assess information quality.', 'Replace the simulated station seed file with provider-verified station feeds, clear provenance and scheduled updates.', 'Integrate a certified mobile-money provider only after completing security, contractual and regulatory requirements.', 'Add cancellation, rescheduling, charger outage reporting and real-time connector-status workflows.', 'Persist route-model configuration only after evaluating it against a representative, consented dataset.', 'Conduct usability testing with EV drivers, charging providers and fleet operators in Kenya.', 'Introduce production secret management, TLS deployment, auditing, monitoring, backups and privacy controls before any public release.']: bullet(s)

chapter_break(); h1('REFERENCES')
for ref in [
'[1] International Energy Agency. (2023). Global EV Outlook 2023. https://www.iea.org/reports/global-ev-outlook-2023',
'[2] Kenya. Data Protection Act, No. 24 of 2019. Office of the Data Protection Commissioner. https://www.odpc.go.ke/data-protection-act-no-24-of-2019',
'[3] Expo. (2026). Expo documentation. https://docs.expo.dev/',
'[4] Express.js. (2026). Express web framework documentation. https://expressjs.com/',
'[5] SQLite. (2026). SQLite documentation. https://www.sqlite.org/docs.html',
'[6] Open Source Routing Machine. (2026). OSRM API documentation. https://project-osrm.org/docs/',
'[7] React Native. (2026). React Native documentation. https://reactnative.dev/docs/getting-started'
]: p(ref)

chapter_break(); h1('APPENDICES')
h2('APPENDIX I: PROJECT BUDGET')
table(['Item','Quantity','Estimated Cost KES','Notes'], [('Laptop and existing development environment','1','0','Existing resource.'), ('Internet and testing data','1','10,000','Estimated academic project use.'), ('Android test access / device support','1','10,000','Estimated allowance.'), ('Documentation, printing and binding','1','8,000','Estimated allowance.'), ('Contingency','1','7,000','Estimated allowance.'), ('Total','','35,000','Subject to actual institutional requirements.')], [2.7,0.8,1.5,1.7])
h2('APPENDIX II: PROJECT SCHEDULE')
table(['Activity','Duration','Output'], [('Requirements and proposal refinement','Weeks 1-2','Requirements and scope.'), ('System and database design','Weeks 3-4','Architecture, API and ERD design.'), ('Backend implementation','Weeks 5-7','Express API, SQLite schema and tests.'), ('Responsive web interface implementation','Weeks 8-10','Authentication, map, booking and payment views.'), ('Route/offline/admin features','Weeks 11-12','Cache, route suggestion and admin console.'), ('Testing and documentation','Weeks 13-14','Test evidence, diagrams and final report.')], [3.0,1.2,2.5])
h2('APPENDIX III: SCREENSHOT AND DIAGRAM INSERTION CHECKLIST')
for s in ['Create Figures 1-4 from the written diagram instructions in Chapters Four and Five; use the exact entities, data stores and external services described.', 'Capture Figures 5-9 from the running prototype using only demo accounts and the simulated station dataset.', 'Keep each figure directly above or below its caption; use a readable landscape layout for the architecture, DFD, use case and ERD diagrams.', 'After inserting visuals, update the List of Figures and the Table of Contents in Microsoft Word.']:
    bullet(s)

doc.core_properties.title = 'Electric Vehicle Charging Locator App Implementation Documentation'
doc.core_properties.author = 'Laura Okari Migosi'
doc.save(OUT)
print(OUT)
