import soap from 'soap';
import { config } from '../config.js';

let clientPromise;

export function getSoapClient() {
  if (!clientPromise) {
    clientPromise = soap.createClientAsync(`${config.soap.url}?wsdl`).catch((error) => {
      clientPromise = null;
      throw error;
    });
  }
  return clientPromise;
}
