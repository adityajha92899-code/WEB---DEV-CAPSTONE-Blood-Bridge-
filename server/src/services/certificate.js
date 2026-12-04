import PDFDocument from 'pdfkit';

// Streams a landscape A4 donation certificate with signatory and hospital seal to `res`
export function writeCertificate(res, { donorName, hospitalName, donatedAt, certificateNo, signatoryName = 'Medical Officer', registrationNo = '' }) {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 50, info: { Title: `Donation certificate ${certificateNo}` } });
  doc.pipe(res);
  const w = doc.page.width;
  const h = doc.page.height;
  const red = '#c8102e';
  const ink = '#14213d';

  doc.rect(24, 24, w - 48, h - 48).lineWidth(3).stroke(red);
  doc.rect(32, 32, w - 64, h - 64).lineWidth(0.75).stroke(ink);

  doc.fillColor(red).font('Helvetica-Bold').fontSize(14).text('BLOODBRIDGE', 0, 66, { align: 'center', characterSpacing: 4 });
  doc.fillColor(ink).font('Helvetica-Bold').fontSize(34).text('Certificate of Blood Donation', 0, 98, { align: 'center' });
  doc.font('Helvetica').fontSize(14).fillColor('#5b667a').text('This certificate is proudly presented to', 0, 162, { align: 'center' });
  doc.font('Helvetica-Bold').fontSize(32).fillColor(red).text(donorName, 60, 192, { align: 'center', width: w - 120 });
  const regText = registrationNo ? ` (Reg. ${registrationNo})` : '';
  doc.font('Helvetica').fontSize(14).fillColor(ink).text(
    `for voluntarily donating blood at ${hospitalName}${regText} on ${new Date(donatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}.`,
    80, 254, { align: 'center', width: w - 160 },
  );
  doc.fontSize(13).fillColor('#5b667a').text('Your generosity can save lives. Thank you.', 0, 312, { align: 'center' });

  // Authorized Medical Signatory
  const sigX = 110;
  const sigY = h - 145;
  doc.font('Helvetica-Oblique').fontSize(18).fillColor(ink).text(signatoryName || 'Medical Officer', sigX, sigY, { width: 230, align: 'center' });
  doc.moveTo(sigX, sigY + 26).lineTo(sigX + 230, sigY + 26).lineWidth(1).stroke(ink);
  doc.font('Helvetica').fontSize(10).fillColor('#5b667a').text(`Authorized Signatory • ${hospitalName}`, sigX, sigY + 32, { width: 230, align: 'center' });

  // Vector Hospital Seal
  const sealX = w - 165;
  const sealY = h - 128;
  doc.save();
  doc.circle(sealX, sealY, 44).lineWidth(2.2).stroke(red);
  doc.circle(sealX, sealY, 36).lineWidth(0.9).dash(3, { space: 2 }).stroke(red);
  doc.undash();
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(red).text('VERIFIED', sealX - 30, sealY - 12, { width: 60, align: 'center' });
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor(ink).text('HOSPITAL SEAL', sealX - 34, sealY + 2, { width: 68, align: 'center' });
  doc.restore();

  doc.font('Helvetica').fontSize(10).fillColor('#5b667a').text(`Certificate no. ${certificateNo}`, 0, h - 68, { align: 'center' });
  doc.end();
}
