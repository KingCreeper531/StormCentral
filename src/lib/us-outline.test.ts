import { expect, it } from "vitest";
import { in48States } from "./us-outline";

it.each([
  ["Detroit", 42.332, -83.046], ["Buffalo", 42.886, -78.878], ["El Paso", 31.759, -106.487], ["San Ysidro", 32.552, -117.043], ["Laredo", 27.506, -99.507],
  ["Blaine, WA", 48.994, -122.747], ["Point Roberts", 48.985, -123.07], ["Northwest Angle", 49.35, -95.07], ["Eastport, ME", 44.906, -66.99], ["Key West", 24.555, -81.78],
  ["Miami Beach", 25.79, -80.13], ["Hatteras", 35.22, -75.69], ["Galveston", 29.3, -94.79], ["Nantucket", 41.283, -70.1], ["Avalon", 33.342, -118.327],
  // On beaches and narrow islands, and just off them: the outline misses some.
  ["Ocean City, MD", 38.336, -75.083], ["Fire Island, NY", 40.632, -73.2], ["Pensacola Beach", 30.33, -87.14], ["Whidbey Island", 48.04, -122.406], ["Nags Head", 35.957, -75.62], ["Biloxi", 30.39, -88.885],
  ["Chicago's lakefront", 41.89, -87.605], ["Destin", 30.383, -86.45], ["Tybee Island", 32, -80.846], ["Coronado", 32.68, -117.185], ["South Padre Island", 26.11, -97.16],
  ["Tangier Island", 37.826, -75.99], ["Grosse Pointe Shores", 42.445, -82.874], ["Calais, ME", 45.189, -67.279],
  ["Manhattan", 40.71, -74.006], ["San Francisco", 37.79, -122.39], ["Seattle", 47.61, -122.34], ["Boston", 42.36, -71.058], ["Washington, DC", 38.9, -77.04], ["Denver", 39.739, -104.99],
])("%s is in the 48 states", (_, lat, lon) => expect(in48States(lat, lon)).toBe(true));

it.each([
  ["Windsor", 42.314, -83.036], ["St. Stephen, NB", 45.194, -67.276], ["Niagara Falls, ON", 43.09, -79.085], ["Toronto", 43.68, -79.63], ["Montreal", 45.5, -73.57], ["Vancouver", 49.28, -123.12], ["White Rock, BC", 49.02, -122.8],
  ["Sault Ste. Marie, ON", 46.52, -84.335], ["Tijuana", 32.533, -117.02], ["Playas de Tijuana", 32.52, -117.123], ["Mexicali", 32.655, -115.47], ["Reynosa", 26.09, -98.28], ["Playa Bagdad", 25.93, -97.153], ["Campobello Island", 44.88, -66.95], ["Tsawwassen", 49.01, -123.08], ["Victoria", 48.43, -123.36], ["Sarnia", 42.97, -82.4], ["Fort Erie", 42.91, -78.92], ["Pelee Island", 41.77, -82.68], ["Wolfe Island, ON", 44.2, -76.4], ["Ciudad Juárez", 31.738, -106.485], ["Nuevo Laredo", 27.477, -99.516], ["Matamoros", 25.87, -97.504],
  ["Monterrey", 25.67, -100.31], ["Nassau", 25.05, -77.35], ["Freeport, Bahamas", 26.53, -78.7], ["Anchorage", 61.2, -149.9], ["Honolulu", 21.3, -157.86], ["San Juan, PR", 18.47, -66.1], ["the open sea", 36, -72], ["ten kilometres off Nags Head", 35.957, -75.5],
])("%s isn't", (_, lat, lon) => expect(in48States(lat, lon)).toBe(false));
