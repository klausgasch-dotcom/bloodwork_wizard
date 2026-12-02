-- Catalog extensions based on real reports (PäLG Kurpfalz / SYNLAB)

-- HbA1c IFCC becomes its own analyte (labs report both % and mmol/mol side by side)
update public.analytes set unit_factors = '{"%":1}' where code = 'HBA1C';

insert into public.analytes (code, name, category, unit, unit_factors, synonyms, ref_low_m, ref_high_m, ref_low_f, ref_high_f, decimals, sort_order) values
('HBA1C_IFCC','HbA1c (IFCC)','Zuckerstoffwechsel','mmol/mol','{"mmol/mol":1,"mmol/molHb":1}','{HbA1c (IFCC),HbA1c IFCC}',20,42,20,42,1,1011),
('EAG','mittlere Glukose (eAG)','Zuckerstoffwechsel','mg/dl','{"mg/dl":1,"mmol/l":18.016}','{mittlere Glukose (eAG),mittlere Glukose,eAG,estimated Average Glucose}',null,null,null,null,0,1012),
('ELP_ALB_P','Albumin (Elektrophorese)','Elektrophorese','%','{"%":1}','{Albumin}',54.2,66.2,54.2,66.2,1,1600),
('ELP_A1_P','α1-Globulin','Elektrophorese','%','{"%":1}','{α1-Globulin,a1-Globulin,Alpha1-Globulin,Alpha-1-Globulin}',3.0,5.8,3.0,5.8,1,1610),
('ELP_A1_A','α1-Globulin (abs.)','Elektrophorese','g/dl','{"g/dl":1,"g/l":0.1}','{α1-Globulin absolut,a1-Globulin absolut,Alpha1-Globulin absolut}',null,null,null,null,1,1611),
('ELP_A2_P','α2-Globulin','Elektrophorese','%','{"%":1}','{α2-Globulin,a2-Globulin,Alpha2-Globulin,Alpha-2-Globulin}',7.3,11.9,7.3,11.9,1,1620),
('ELP_A2_A','α2-Globulin (abs.)','Elektrophorese','g/dl','{"g/dl":1,"g/l":0.1}','{α2-Globulin absolut,a2-Globulin absolut,Alpha2-Globulin absolut}',null,null,null,null,1,1621),
('ELP_B_P','β-Globulin','Elektrophorese','%','{"%":1}','{β-Globulin,ß-Globulin,B-Globulin,Beta-Globulin}',8.7,13.3,8.7,13.3,1,1630),
('ELP_B_A','β-Globulin (abs.)','Elektrophorese','g/dl','{"g/dl":1,"g/l":0.1}','{β-Globulin absolut,ß-Globulin absolut,Beta-Globulin absolut}',null,null,null,null,1,1631),
('ELP_G_P','γ-Globulin','Elektrophorese','%','{"%":1}','{γ-Globulin,y-Globulin,Gamma-Globulin}',11.8,17.8,11.8,17.8,1,1640),
('ELP_G_A','γ-Globulin (abs.)','Elektrophorese','g/dl','{"g/dl":1,"g/l":0.1}','{γ-Globulin absolut,y-Globulin absolut,Gamma-Globulin absolut}',null,null,null,null,1,1641),
('AGQ','Albumin/Globulin-Quotient','Elektrophorese','','{"":1,"kA":1,"Index":1}','{Albumin/Globulin Quot.,Albumin/Globulin-Quotient,A/G-Quotient}',null,null,null,null,1,1650),
('AFP','α1-Fetoprotein (AFP)','Tumormarker','ng/ml','{"ng/ml":1,"µg/l":1,"IU/ml":1.21}','{α1-Fetoprotein,a1-Fetoprotein,Alpha-Fetoprotein,AFP}',0,8.1,0,8.1,1,1700),
('CEA','CEA','Tumormarker','µg/l','{"µg/l":1,"ng/ml":1}','{CEA,Carcinoembryonales Antigen}',0,5,0,5,2,1710),
('BHCG','β-HCG','Tumormarker','mIU/ml','{"mIU/ml":1,"IU/l":1}','{β-HCG,beta-HCG,b-HCG,ß-HCG,HCG}',0,1.8,0,5,1,1720),
('FPSA','freies PSA','Tumormarker','ng/ml','{"ng/ml":1,"µg/l":1}','{freies PSA,fPSA,PSA frei}',null,null,null,null,2,1730),
('FPSA_Q','fPSA/PSA-Quotient','Tumormarker','','{"":1,"Index":1}','{freies PSA/PSA-Quotient,fPSA/PSA-Quotient,PSA-Quotient,Quotient fPSA/tPSA}',null,null,null,null,2,1740),
('ANTIHBS','Anti-HBs','Infektiologie','IU/l','{"IU/l":1,"mIU/ml":1}','{Anti-HBs-Ak,Anti-HBs,HBs-Antikörper}',10,null,10,null,0,1800);

-- move PSA to the tumour marker group
update public.analytes set category = 'Tumormarker', sort_order = 1705 where code = 'PSA';

-- extra synonyms seen in reports
update public.analytes set synonyms = synonyms || '{y-GT,g-GT,GGT (gamma-GT)}' where code = 'GGT';
update public.analytes set synonyms = synonyms || '{LDL-Cholesterin (homogen),LDL-Chol.}' where code = 'LDL';
update public.analytes set synonyms = synonyms || '{eGFR n.CKD-EPI (Krea.),eGFR n.CKD-EPI-Formel(Krea.),eGFR n. CKD-EPI}' where code = 'EGFR';
update public.analytes set synonyms = synonyms || '{TSH basal (3.Gen.)}' where code = 'TSH';
update public.analytes set synonyms = synonyms || '{Vitamin D (25-OH),25-OH-Vitamin D3 (Calcidiol)}' where code = 'VITD';
update public.analytes set synonyms = synonyms || '{Neutrophile abs.}' where code = 'NEUT_A';
update public.analytes set synonyms = synonyms || '{Lymphozyten abs.}' where code = 'LYMPH_A';
update public.analytes set synonyms = synonyms || '{Eosinophile abs.}' where code = 'EOS_A';
update public.analytes set synonyms = synonyms || '{Monozyten abs.}' where code = 'MONO_A';
update public.analytes set synonyms = synonyms || '{Basophile abs.}' where code = 'BASO_A';
update public.analytes set synonyms = synonyms || '{Albumin absolut}' where code = 'ALB';
update public.analytes set synonyms = synonyms || '{Gesamt-Eiweiß}' where code = 'GE';
update public.analytes set synonyms = synonyms || '{Quick/TPZ}' where code = 'QUICK';
