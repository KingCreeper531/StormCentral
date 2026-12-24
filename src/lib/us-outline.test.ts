import { expect, it } from "vitest";
import { in48States } from "./us-outline";

it.each([
  ["Detroit", 42.332, -83.046], ["Buffalo", 42.886, -78.878], ["El Paso", 31.759, -106.487], ["San Ysidro", 32.552, -117.043], ["Laredo", 27.506, -99.507],
  ["Blaine, WA", 48.994, -122.747], ["Point Roberts", 48.985, -123.07], ["Northwest Angle", 49.35, -95.07], ["Eastport, ME", 44.906, -66.99], ["Key West", 24.555, -81.78],
  ["Miami Beach", 25.79, -80.13], ["Hatteras", 35.22, -75.69], ["Galveston", 29.3, -94.79], ["Nantucket", 41.283, -70.1], ["Avalon", 33.342, -118.327],
  ["Manhattan", 40.71, -74.006], ["San Francisco", 37.79, -122.39], ["Seattle", 47.61, -122.34], ["Boston", 42.36, -71.058], ["Washington, DC", 38.9, -77.04], ["Denver", 39.739, -104.99],
])("%s is in the 48 states", (_, lat, lon) => expect(in48States(lat, lon)).toBe(true));

it.each([
  ["Windsor", 42.314, -83.036], ["Niagara Falls, ON", 43.09, -79.085], ["Toronto", 43.68, -79.63], ["Montreal", 45.5, -73.57], ["Vancouver", 49.28, -123.12], ["White Rock, BC", 49.02, -122.8],
  ["Sault Ste. Marie, ON", 46.52, -84.335], ["Tijuana", 32.533, -117.02], ["Ciudad Juárez", 31.738, -106.485], ["Nuevo Laredo", 27.477, -99.516], ["Matamoros", 25.87, -97.504],
  ["Monterrey", 25.67, -100.31], ["Nassau", 25.05, -77.35], ["Freeport, Bahamas", 26.53, -78.7], ["Anchorage", 61.2, -149.9], ["Honolulu", 21.3, -157.86], ["San Juan, PR", 18.47, -66.1], ["the open sea", 36, -72],
])("%s isn't", (_, lat, lon) => expect(in48States(lat, lon)).toBe(false));
