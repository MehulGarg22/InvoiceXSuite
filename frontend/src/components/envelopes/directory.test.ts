import {readDirectory,type PositionedText} from './directory';
import {parseAddress} from './model';

const text=(x:number,y:number,value:string,width=.09):PositionedText=>({text:value,region:{x,y,width,height:.016}});

test('reads numbered directory rows with wrapped cells and leaves the issuer heading and footer out',()=>{
  const fragments=[
    text(.06,.03,'Example Issuer'),text(.06,.06,'Issuer phone 0199 9876543'),
    text(.07,.14,'No.',.035),text(.16,.14,'Customer Name',.15),text(.39,.14,'Address'),text(.75,.14,'Phone No.'),
    text(.078,.18,'1',.01),text(.16,.18,'Example Trade',.12),text(.16,.20,'Distribution'),
    text(.39,.18,'9/12 Sample Road'),text(.39,.21,'Sample Town (Sample District) - 181102'),
    text(.39,.248,'JAMMU & KASHMIR'),text(.75,.18,'0123 4567890,'),text(.75,.20,'+91 98765 43210'),
    text(.079,.26,'2',.01),text(.16,.26,'Demo Shop'),text(.39,.26,'19 Demo Lane'),
    text(.39,.28,'Sample Town - 250002'),text(.39,.30,'Uttar Pradesh'),
    text(.06,.35,'Total: 2'),text(.86,.95,'Page 1 of 1'),
  ];
  const rows=readDirectory(fragments);
  expect(rows?.map(row=>parseAddress(row.raw))).toEqual([
    {name:'Example Trade Distribution',street:'9/12 Sample Road',city:'Sample Town',district:'Sample District',state:'JAMMU & KASHMIR',pin:'181102',phones:'0123 4567890\n+91 98765 43210'},
    {name:'Demo Shop',street:'19 Demo Lane',city:'Sample Town',district:'',state:'Uttar Pradesh',pin:'250002',phones:''},
  ]);
  expect(rows?.[0].cells.phones?.x).toBeCloseTo(.746);
  expect(rows?.[1].cells.phones).toBeUndefined();
});

test('finds relocated and reordered headings, including headings split into words',()=>{
  const fragments=[
    text(.12,.22,'Mobile'),text(.36,.22,'Mailing',.055),text(.42,.22,'Address'),text(.78,.22,'Party',.052),text(.84,.22,'Name'),
    text(.12,.29,'09876543210'),text(.36,.29,'5 Example Lane'),text(.78,.29,'Example Shop'),
    text(.36,.31,'Sample Town - 250002'),text(.36,.33,'Uttar Pradesh'),
    text(.36,.40,'6 Example Lane'),text(.78,.40,'Next Shop'),text(.36,.42,'Sample Town - 250003'),text(.36,.44,'Uttar Pradesh'),
  ];
  expect(readDirectory(fragments)?.map(row=>parseAddress(row.raw))).toMatchObject([
    {name:'Example Shop',street:'5 Example Lane',pin:'250002',phones:'09876543210'},
    {name:'Next Shop',street:'6 Example Lane',pin:'250003',phones:''},
  ]);
});

test('returns an unresolved directory when closely spaced rows cannot be separated safely',()=>{
  expect(readDirectory([text(.1,.12,'Customer Name'),text(.37,.12,'Address'),
    text(.1,.16,'Example Trade'),text(.37,.16,'19 Example Road'),text(.1,.18,'Distribution'),text(.37,.18,'Sample Town - 250002'),text(.37,.20,'Uttar Pradesh')])).toEqual([]);
  expect(readDirectory([text(.08,.1,'To,'),text(.1,.13,'Example Company')])).toBeUndefined();
});

test('does not treat a fragment spanning two recipient columns as a trustworthy row',()=>{
  expect(readDirectory([text(.05,.1,'No.',.025),text(.14,.1,'Name'),text(.4,.1,'Address'),text(.73,.1,'Phones'),
    text(.06,.16,'1',.017),text(.14,.16,'Example Office'),text(.4,.16,'Joined address and phone fragment',.45)])).toEqual([]);
});

test('keeps words with descenders and punctuation on the same OCR address line',()=>{
  const differingHeight={text:'Sample',region:{x:.39,y:.218,width:.075,height:.026}};
  const shortDash={text:'-',region:{x:.556,y:.229,width:.008,height:.003}};
  const rows=readDirectory([text(.06,.10,'No.',.03),text(.17,.10,'Name'),text(.39,.10,'Address'),
    text(.065,.18,'1',.01),text(.17,.18,'Sample Office'),text(.39,.18,'27 Sample Road'),
    differingHeight,text(.48,.218,'Town',.066),shortDash,text(.58,.218,'250004'),text(.39,.256,'Uttar Pradesh')]);
  expect(parseAddress(rows?.[0].raw??'')).toMatchObject({street:'27 Sample Road',city:'Sample Town',pin:'250004',state:'Uttar Pradesh'});
});

test('ignores a full-width customer-count footer immediately after the last address',()=>{
  const entries=readDirectory([
    text(.085,.173,'No.',.03),text(.165,.173,'Customer Name',.135),text(.398,.173,'Address',.07),text(.745,.173,'Phone No.',.09),
    text(.114,.202,'1',.01),text(.165,.202,'Example Store',.12),text(.398,.202,'27 Sample Road',.15),text(.745,.202,'01234567890',.10),
    text(.398,.220,'Example Town - 250004',.19),text(.398,.238,'Uttar Pradesh',.13),
    text(.085,.262,'Total unique customer entries: 1 (including the last row).',.766),
    text(.085,.955,'Synthetic Customer Directory',.4),text(.844,.955,'Page 1 of 1',.075),
  ]);
  expect(entries).toHaveLength(1);
  expect(parseAddress(entries![0].raw)).toMatchObject({name:'Example Store',street:'27 Sample Road',pin:'250004',phones:'01234567890'});
});

test('reads city, district, state and PIN from separate columns without merging recipients',()=>{
  const fragments=[
    text(.04,.14,'No.',.026),text(.105,.14,'Name',.06),text(.28,.14,'Street',.052),text(.43,.14,'City',.037),
    text(.55,.14,'District',.06),text(.68,.14,'State',.046),text(.82,.14,'PIN Code',.075),
    text(.044,.19,'1',.013),text(.105,.19,'Example Co.',.11),text(.28,.19,'9 Example Rd',.11),text(.43,.19,'Test Town',.08),
    text(.55,.19,'East District',.104),text(.68,.19,'Uttar Pradesh',.114),text(.82,.19,'250002',.063),
    text(.044,.23,'2',.013),text(.105,.23,'Second Co.',.10),text(.28,.23,'8 Example Rd',.11),text(.43,.23,'Meerut',.062),
    text(.68,.23,'Uttar Pradesh',.114),text(.82,.23,'250003',.063),
  ];
  expect(readDirectory(fragments)?.map(row=>parseAddress(row.raw))).toMatchObject([
    {name:'Example Co.',street:'9 Example Rd',city:'Test Town',district:'East District',state:'Uttar Pradesh',pin:'250002'},
    {name:'Second Co.',street:'8 Example Rd',city:'Meerut',district:'',state:'Uttar Pradesh',pin:'250003'},
  ]);
});
