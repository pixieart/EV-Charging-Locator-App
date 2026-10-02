from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path('.doc_work/diagrams')
OUT.mkdir(parents=True, exist_ok=True)
W, H = 1800, 980
NAVY, GREEN, LIGHT_GREEN, LIGHT_BLUE, GREY, INK, WHITE = '#183A37', '#2E7D5B', '#E9F6EE', '#EAF2F8', '#F5F6F6', '#17202A', '#FFFFFF'

def font(size, bold=False):
    candidates = [
        'C:/Windows/Fonts/arialbd.ttf' if bold else 'C:/Windows/Fonts/arial.ttf',
        'C:/Windows/Fonts/calibrib.ttf' if bold else 'C:/Windows/Fonts/calibri.ttf',
    ]
    for candidate in candidates:
        if Path(candidate).exists(): return ImageFont.truetype(candidate, size)
    return ImageFont.load_default()

F_TITLE, F_BOX, F_SMALL, F_LABEL = font(38, True), font(28, True), font(23), font(22, True)

def canvas(title):
    im = Image.new('RGB', (W, H), WHITE); d = ImageDraw.Draw(im)
    d.text((60, 35), title, font=F_TITLE, fill=INK)
    d.line((60, 92, W-60, 92), fill=GREEN, width=5)
    return im, d

def box(d, xy, title, lines=(), fill=LIGHT_GREEN):
    x1,y1,x2,y2=xy; d.rounded_rectangle(xy, radius=22, fill=fill, outline=NAVY, width=4)
    title_y=y1+22; d.multiline_text((x1+18,title_y), title, font=F_BOX, fill=INK, spacing=5)
    yy=title_y+45*len(title.split('\n'))+16
    for line in lines:
        d.multiline_text((x1+18,yy), line, font=F_SMALL, fill=INK, spacing=4)
        yy += 32*len(line.split('\n'))+10

def arrow(d, start, end, label=None, color=NAVY):
    d.line([start,end], fill=color, width=5)
    x1,y1=start; x2,y2=end; import math
    a=math.atan2(y2-y1,x2-x1); head=18
    for off in (2.6,-2.6): d.line([(x2,y2),(x2-head*math.cos(a+off),y2-head*math.sin(a+off))],fill=color,width=5)
    if label:
        mx,my=(x1+x2)//2,(y1+y2)//2; d.rounded_rectangle((mx-120,my-21,mx+120,my+21),radius=8,fill=WHITE)
        d.text((mx-110,my-15),label,font=F_SMALL,fill=INK)

def architecture():
    im,d=canvas('EV Charging Locator System Architecture')
    box(d,(75,190,425,390),'Driver Responsive\nWeb Interface',['React Native / Expo Web','Responsive browser views','Station cache'],LIGHT_BLUE)
    box(d,(75,545,425,805),'Administrator\nBrowser',['Admin console','User and station review'],LIGHT_BLUE)
    box(d,(675,320,1125,615),'Express API',['JWT authentication','Booking, payment and wallet logic','Route ranking','Admin authorization'],LIGHT_GREEN)
    box(d,(675,755,1125,925),'SQLite Database',['users, vehicles, stations','bookings, payments'],GREY)
    box(d,(1360,190,1725,390),'OSRM Public\nRouting Service',['Optional road-route geometry'],LIGHT_BLUE)
    box(d,(1360,565,1725,805),'Simulated Station\nSeed Data',['25 academic demo stations','Inserted into SQLite'],GREY)
    arrow(d,(425,290),(675,410),'HTTPS API')
    arrow(d,(425,675),(675,535),'HTTPS API')
    arrow(d,(900,615),(900,755),'SQL')
    arrow(d,(1125,415),(1360,290),'Coordinates')
    arrow(d,(1360,340),(1125,470),'Route geometry')
    arrow(d,(1360,690),(1125,825),'Seed on start')
    im.save(OUT/'figure1_architecture.png')

def dfd():
    im,d=canvas('Context Data Flow Diagram')
    box(d,(70,350,380,565),'Driver',['Registration and login','Booking and payment request','Route inputs'],LIGHT_BLUE)
    box(d,(690,280,1130,650),'EV Charging Locator\nSystem',['Authentication','Station discovery and cache','Bookings and simulated payments','Route suggestion'],LIGHT_GREEN)
    box(d,(1420,350,1730,565),'Administrator',['Admin login','Review user and station data'],LIGHT_BLUE)
    box(d,(690,760,1130,900),'OSRM Routing Service',['Coordinates / road geometry'],GREY)
    arrow(d,(380,410),(690,410),'requests')
    arrow(d,(690,500),(380,500),'stations, receipts, routes')
    arrow(d,(1130,410),(1420,410),'admin data')
    arrow(d,(1420,500),(1130,500),'admin requests')
    arrow(d,(830,650),(830,760))
    arrow(d,(1010,760),(1010,650))
    d.text((705,675),'coordinates',font=F_SMALL,fill=INK)
    d.text((945,675),'road geometry',font=F_SMALL,fill=INK)
    im.save(OUT/'figure2_context_dfd.png')

def usecase():
    im,d=canvas('Driver and Administrator Use Case Diagram')
    # actors
    d.ellipse((95,270,165,340),outline=NAVY,width=4); d.line((130,340,130,460),fill=NAVY,width=4); d.line((75,395,185,395),fill=NAVY,width=4); d.line((130,460,80,540),fill=NAVY,width=4); d.line((130,460,180,540),fill=NAVY,width=4); d.text((70,560),'Driver',font=F_BOX,fill=INK)
    d.ellipse((1630,270,1700,340),outline=NAVY,width=4); d.line((1665,340,1665,460),fill=NAVY,width=4); d.line((1610,395,1720,395),fill=NAVY,width=4); d.line((1665,460,1615,540),fill=NAVY,width=4); d.line((1665,460,1715,540),fill=NAVY,width=4); d.text((1560,560),'Administrator',font=F_BOX,fill=INK)
    d.rounded_rectangle((315,150,1485,835),radius=22,outline=GREEN,width=5)
    d.text((755,165),'EV Charging Locator System',font=F_BOX,fill=INK)
    cases=[('Register / Sign in',(520,280)),('Manage vehicles',(520,420)),('View stations and cache',(520,560)),('Book charging slot',(990,280)),('Pay by M-Pesa or wallet',(990,420)),('Change booking and refund',(990,560)),('Review users and stations',(990,700))]
    for label,(x,y) in cases:
        d.ellipse((x-185,y-45,x+185,y+45),fill=LIGHT_GREEN,outline=NAVY,width=3); tw=d.textbbox((0,0),label,font=F_SMALL)[2]; d.text((x-tw//2,y-15),label,font=F_SMALL,fill=INK)
    for target in [(335,280),(335,420),(335,560),(805,280),(805,420),(805,560)]: arrow(d,(185,405),target)
    arrow(d,(1610,405),(1175,700))
    im.save(OUT/'figure3_use_case.png')

def erd():
    im,d=canvas('Entity Relationship Diagram')
    entities=[
        ('USERS',['PK id','full_name','email UNIQUE','phone_number UNIQUE','password_hash','role'],(60,180,365,505)),
        ('VEHICLES',['PK id','FK user_id','type','registration UNIQUE'],(430,170,735,445)),
        ('STATIONS',['PK id','name, address, city','latitude, longitude','available_slots','connector_type','price_per_kwh'],(430,590,735,900)),
        ('BOOKINGS',['PK id','FK user_id','FK station_id','vehicle_registration','slot_time','reservation_day'],(840,315,1160,650)),
        ('PAYMENTS',['PK id','FK user_id','booking_id','amount, method','phone_number','status','encrypted_payload'],(1250,200,1535,565)),
        ('WALLET TRANSACTIONS',['PK id','FK user_id','booking_id, payment_id','amount, type','created_at'],(1250,650,1535,890)),
    ]
    # Relationship lines are drawn first so entity cards remain readable.
    arrow(d,(365,310),(430,310))
    arrow(d,(365,435),(840,450))
    arrow(d,(735,710),(840,560))
    arrow(d,(1160,450),(1250,420))
    arrow(d,(365,465),(1250,760))
    arrow(d,(1160,590),(1250,760))
    for name,fields,xy in entities:
        x1,y1,x2,y2=xy; d.rounded_rectangle(xy,radius=15,fill=WHITE,outline=NAVY,width=4); d.rounded_rectangle((x1,y1,x2,y1+55),radius=15,fill=GREEN,outline=NAVY,width=3); d.text((x1+15,y1+11),name,font=F_LABEL,fill=WHITE)
        yy=y1+73
        for f in fields: d.text((x1+15,yy),f,font=F_SMALL,fill=INK); yy+=34
    d.text((360,280),'1 : many',font=F_SMALL,fill=INK)
    d.text((690,455),'1 : many',font=F_SMALL,fill=INK)
    d.text((745,655),'1 : many',font=F_SMALL,fill=INK)
    d.text((1165,395),'0 : many',font=F_SMALL,fill=INK)
    d.text((980,710),'1 : many',font=F_SMALL,fill=INK)
    im.save(OUT/'figure4_erd.png')

architecture(); dfd(); usecase(); erd()
print('Generated', len(list(OUT.glob('*.png'))), 'diagram images')
