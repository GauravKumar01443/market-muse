/* Invented data for the demo. None of these clients, projects or results are real. */
(function (root) {
  const P = [
['Launch film','Kumo Skincare','2026-01','3D product film',1,3200,850,120,0,28,2],
['Social cutdowns','Volt Hydration','2026-01','Social cutdown',6,1500,420,60,300,22,3],
['Winter stills','Harbor Coffee','2026-02','Product renders',8,1200,260,45,240,14,1],
['Earbud reveal','Nordlys Audio','2026-02','3D product film',1,2800,900,110,560,38,5],
['Flavour drop','Volt Hydration','2026-03','3D product film',1,4200,1150,150,0,34,2],
['Trail pack shots','Peak & Pine','2026-03','Product renders',10,1400,340,50,280,18,2],
['Speaker teaser','Nordlys Audio','2026-04','AI ad concept',2,1100,180,140,220,24,6],
['Serum hero film','Kumo Skincare','2026-04','3D product film',1,3600,920,130,0,30,2],
['Summer cutdowns','Volt Hydration','2026-05','Social cutdown',8,2100,520,70,0,24,2],
['Carry-on film','Atlas Luggage','2026-05','3D product film',1,2400,980,120,480,36,4],
['Cold brew spot','Harbor Coffee','2026-06','AI ad concept',2,1600,220,160,0,16,1],
['Festival campaign','Volt Hydration','2026-06','3D product film',2,7800,2300,260,0,62,3],
['Jacket renders','Peak & Pine','2026-07','Product renders',12,1700,410,60,340,20,1],
['Headphone cutdowns','Nordlys Audio','2026-07','Social cutdown',5,1000,390,50,200,26,5],
['Sunscreen concepts','Kumo Skincare','2026-08','AI ad concept',3,2400,310,210,0,20,2],
['Cabin range stills','Atlas Luggage','2026-08','Product renders',9,1100,360,50,220,21,4],
['Autumn tent film','Peak & Pine','2026-09','3D product film',1,3400,960,130,680,32,2],
['Electrolyte launch','Volt Hydration','2026-09','3D product film',1,4600,1200,150,0,33,2],
['Pumpkin cutdowns','Harbor Coffee','2026-10','Social cutdown',5,1350,330,50,0,15,1],
['Soundbar film','Nordlys Audio','2026-10','3D product film',1,3000,1050,120,600,40,5],
['Gift set film','Kumo Skincare','2026-11','3D product film',1,4100,980,140,0,29,1],
['Black Friday cuts','Volt Hydration','2026-11','Social cutdown',10,2800,680,90,0,28,3],
['Weekender concepts','Atlas Luggage','2026-12','AI ad concept',2,1300,240,150,260,22,4],
['Holiday stills','Harbor Coffee','2026-12','Product renders',8,1350,270,45,0,12,1]];
  const C = [
['Flavour drop launch','Volt Hydration','Instagram','2026-03',4000,900,15800,620000,8700],
['Serum hero','Kumo Skincare','Instagram','2026-04',3200,1100,11900,410000,5300],
['Speaker teaser','Nordlys Audio','YouTube','2026-04',2600,600,4100,380000,2300],
['Summer cutdowns','Volt Hydration','TikTok','2026-05',2800,500,13600,910000,11800],
['Festival campaign','Volt Hydration','TikTok','2026-06',5200,1500,22400,1650000,19500],
['Cold brew spot','Harbor Coffee','Instagram','2026-06',1500,450,4700,205000,2600],
['Jacket search ads','Peak & Pine','Google Shopping','2026-07',1800,300,7200,96000,3100],
['Autumn tent film','Peak & Pine','YouTube','2026-09',3000,900,5600,430000,2900],
['Electrolyte launch','Volt Hydration','Instagram','2026-09',4400,1000,16100,640000,8200],
['Soundbar film','Nordlys Audio','YouTube','2026-10',3400,1000,6300,510000,3300],
['Gift set film','Kumo Skincare','TikTok','2026-11',3600,900,14900,980000,12100],
['Energy explainer','Volt Hydration','YouTube','2026-10',3100,800,5900,470000,3000],
['Skincare routine','Kumo Skincare','Google Shopping','2026-10',1700,250,6100,88000,2700],
['Holiday bags','Atlas Luggage','Google Shopping','2026-12',2200,350,8300,121000,3600]];
  const pk = ['project','client','month','type','units','revenue','freelancers','tools','platform_fee','hours','revisions'];
  const ck = ['campaign','client','channel','month','spend','creative_cost','revenue','impressions','clicks'];
  const o = (k, r) => Object.fromEntries(k.map((x, i) => [x, r[i]]));
  const api = { projects: P.map(r => o(pk, r)), campaigns: C.map(r => o(ck, r)) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sample = api;
})(typeof window !== 'undefined' ? window : globalThis);
