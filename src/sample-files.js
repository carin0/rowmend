// Made-up sample files. No real companies, people or invoices.
// The same files are in the samples folder.

export const SAMPLE_FILES = [
  {
    file: 'SAMPLE invoices January.csv',
    text: `Northwind Garden Studio - SAMPLE DATA,,,,,
Exported 02/02/2026,,,,,
,,,,,
Invoice #,Date,Client,Description,Amount,Status
INV-1001,05/01/2026,Maple & Co,Garden plan,€450.00,Paid
INV-1002,07/01/2026,  BRIGHT KITCHENS LTD ,Planter boxes,"€1,280.50",paid
INV-1003,12/01/2026,Oak Street Cafe,Window herbs,€96.00,Paid
,,,,,
INV-1004,14/01/2026,Maple & Co,Monthly care,€220.00,PAID
INV-1005,19/01/2026,Harbour Books,Shop front plants,€312.75,Unpaid
Invoice #,Date,Client,Description,Amount,Status
INV-1006,22/01/2026,bright kitchens ltd,Herb wall,€840.00,Paid
INV-1007,26/01/2026,Oak Street Café,Monthly care,€120.00,Paid
INV-1008,30/01/2026,Lina Verhoef,Balcony plan,tbc,Unpaid
,,,Total,"€3,319.25",
`,
  },
  {
    file: 'SAMPLE sales export Feb.csv',
    text: `Order Date;Reference;Customer name;Item;Net amount (EUR);VAT;Total incl. VAT;Payment status
2 Feb 2026;INV-1009;Harbour Books;Monthly care;100,00;21,00;121,00;Paid
4 Feb 2026;INV-1010;OAK STREET CAFE;Terrace boxes;1.150,00;241,50;1.391,50;Paid
09.02.2026;INV-1011;Tulip Yoga;Lobby plants;380,00;79,80;459,80;Unpaid
13.02.2026;INV-1012;Maple & Co.;Spring planting;2.040,00;428,40;2.468,40;Paid
16.02.2026;INV-1013;Lina Verhoef;Balcony planting;265,00;55,65;;Paid
18.02.2026;INV-1014;Tulip Yoga;Monthly care;90,00;18,90;180,90;Paid
24.02.2026;INV-1015;Harbour Books;Returned pots;-40,00;-8,40;-48,40;Paid
`,
  },
  {
    file: 'SAMPLE bookkeeper list.xlsx',
    sheetName: 'Q1',
    rows: [
      ['Q1 overview (sample data)', '', '', '', '', ''],
      ['', '', '', '', '', ''],
      ['Inv No', 'Inv Date', 'Customer', 'Total (EUR)', 'Paid', 'Booked by'],
      ['INV-1002', '2026-01-07', 'Bright Kitchens Ltd', 1280.5, 'Paid', 'Sam'],
      ['INV-1005', '2026-01-19', 'Harbour Books', 312.75, 'Paid', 'Sam'],
      ['INV-1012', '2026-02-13', 'Maple & Co', 2468.4, 'Paid', 'Sam'],
      ['INV-1016', '2026-03-03', 'Maple & Co', 220, 'Paid', 'Noor'],
      ['INV-1017', '2026-03-09', 'Bright Kitchens Ltd', 615, 'Unpaid', 'Noor'],
      ['INV-1018', '', 'Tulip Yoga', 108.9, 'Paid', 'Noor'],
      ['INV-1019', '2026-03-20', 'Oak Street Cafe', 145.2, 'Unpaid', 'Noor'],
      ['Grand total', '', '', 5150.75, '', ''],
    ],
  },
];
