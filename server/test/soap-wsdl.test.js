import test from 'node:test';
import assert from 'node:assert/strict';
import { getWsdlXml } from '../src/soap/cv-soap-server.js';

test('getWsdlXml returns the SOAP WSDL definition with CvService operations', () => {
  const xml = getWsdlXml();
  assert.equal(typeof xml, 'string');
  assert.match(xml, /wsdl:definitions/);
  assert.match(xml, /CvService/);
  assert.match(xml, /GetCvSummary/);
  assert.match(xml, /ValidateCv/);
});
