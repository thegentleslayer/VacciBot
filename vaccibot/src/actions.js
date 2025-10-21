// src/actions.js
import { state } from "./state.js";
import { botReply } from "./ui.js";
import { ensurePharmaciesLoaded, findNearest, lineForPharmacy } from "./pharmacy.js";
import { specialistFor } from "./specialists.js";
import { openMapsQueryAroundLatLon, openDoctolibCity } from "./links.js";


// Liste les pharmacies proches (par géoloc si dispo, sinon par ville)
export async function proposeNearbyPharmacies(){
  await ensurePharmaciesLoaded();

  const { userData } = state;

  if (userData.location) {
    const list = findNearest(userData.location.latitude, userData.location.longitude, 3);
    if (list.length){
      let text = "Voici des pharmacies proches où vous pouvez vous faire vacciner 💉 :<br>";
      list.forEach(p => text += lineForPharmacy(p));
      botReply(text, 800);
      return;
    }
  }

  if (userData.lastCity){
    const match = state.pharmacies
      .filter(p => p.city && p.city.toLowerCase().includes(userData.lastCity.toLowerCase()))
      .slice(0, 3);
    if (match.length){
      let text = `Voici des pharmacies à ${userData.lastCity} 💉 :<br>`;
      match.forEach(p => text += lineForPharmacy(p));
      botReply(text, 800);
      return;
    }
  }

  botReply("Je n’ai trouvé aucune pharmacie à proximité immédiate. Donnez-moi votre ville pour affiner la recherche.");
}

// Propose les liens médecin (Doctolib + Maps) SANS redemander la localisation si on l'a déjà
export async function proposeSpecialistLinks(){
  const { userData } = state;
  const specialty = specialistFor(userData.symptomes || "");

  const city = userData.lastCity || "votre ville";
  const specSlug = specialty.toLowerCase().replace(/\s+/g, "-");
  const doctolibUrl = `https://www.doctolib.fr/${specSlug}/${encodeURIComponent(city)}`;

  const mapsUrl = userData.location
    ? `https://www.google.com/maps/search/${encodeURIComponent(specialty)}/@${userData.location.latitude},${userData.location.longitude},14z`
    : `https://www.google.com/maps/search/${encodeURIComponent(specialty + " " + city)}`;

  const text =
    `Vous pouvez consulter un <b>${specialty}</b> 🩺 pour vos symptômes.<br>` +
    `👉 <a href="${doctolibUrl}" target="_blank">Prendre RDV sur Doctolib</a><br>` +
    `👉 <a href="${mapsUrl}" target="_blank">Voir sur Google Maps</a>`;

  botReply(text);
}

// Géoloc pour vaccination → affiche pharmacies → redirige vers médecins (Maps + Doctolib si ville connue)
export function handleGeolocForPharmacies(){
  botReply("Je recherche votre position…");

  navigator.geolocation.getCurrentPosition(async (pos)=>{
    state.userData.location = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
    botReply("Localisation obtenue 📍");

    // 1) Pharmacies proches (vaccination)
    await proposeNearbyPharmacies();

    // 2) Redirection médecins du secteur
    const specialty = specialistFor(state.userData.symptomes || "");
    botReply("Je vous redirige vers les médecins de votre secteur afin de prendre RDV pour vos symptômes…");

    const { latitude, longitude } = state.userData.location;
    // Ouvre Google Maps autour de la position
    openMapsQueryAroundLatLon(specialty, latitude, longitude);

    // Si on connaît déjà une ville, on ouvre aussi Doctolib ciblé
    if (state.userData.lastCity) {
      openDoctolibCity(specialty, state.userData.lastCity);
    }

    // Nettoyage du contexte / fin de flow
    state.currentQuestion = null;
    if (state.flow) state.flow.step = "END";
  }, ()=>{
    botReply("Impossible d'accéder à la géolocalisation. Donnez-moi votre ville :");
    state.currentQuestion = "askCityForVaccination";
  });
}

// Géoloc pour orienter vers un médecin spécialiste des symptômes
export function handleGeolocForSpecialist(){
  botReply("Je recherche votre position…");
  navigator.geolocation.getCurrentPosition(async (pos) => {
    state.userData.location = {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude
    };
    botReply("Localisation obtenue 📍 J’ouvre les résultats…");

    // Quelle spécialité pour les symptômes actuels ?
    const specialty = specialistFor(state.userData.symptomes || "");

    // Ouvre Google Maps autour de l’utilisateur
    openMapsQueryAroundLatLon(
      specialty,
      state.userData.location.latitude,
      state.userData.location.longitude
    );

    // Poste aussi les liens utiles dans le chat (Doctolib + Maps)
    await proposeSpecialistLinks();

    // Si on connaît déjà une ville, on ouvre Doctolib ciblé en plus (optionnel)
    if (state.userData.lastCity) {
      openDoctolibCity(specialty, state.userData.lastCity);
    }

    // Nettoyage / fin de flow
    state.currentQuestion = null;
    if (state.flow) state.flow.step = "END";
  }, () => {
    botReply("Impossible d'accéder à la géolocalisation. Donnez-moi votre ville :");
    state.currentQuestion = "askCityForSpecialist";
  });
}

