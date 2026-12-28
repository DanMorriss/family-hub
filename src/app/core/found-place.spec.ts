import { nominatimPlace } from '../testing/days-out';
import { readFoundPlaces } from './found-place';

describe('readFoundPlaces', () => {
  const areaOf = (place: Record<string, unknown>) =>
    readFoundPlaces([nominatimPlace(place)])[0].area;

  it('reads the name, area and location', () => {
    expect(readFoundPlaces([nominatimPlace()])).toEqual([
      {
        name: 'Yorkshire Wildlife Park',
        area: 'Doncaster, South Yorkshire',
        location: {
          lat: 53.5002543,
          lon: -1.0377614,
          address: expect.stringContaining('Hurst Lane') as string,
        },
      },
    ]);
  });

  it("leaves a town's own name out of its area, and says which country abroad", () => {
    expect(
      areaOf({
        name: 'Skipton',
        address: { town: 'Skipton', county: 'North Yorkshire', country_code: 'gb' },
      }),
    ).toBe('North Yorkshire');
    expect(
      areaOf({
        name: 'Efteling',
        address: {
          town: 'Kaatsheuvel',
          state: 'North Brabant',
          country: 'Netherlands',
          country_code: 'nl',
        },
      }),
    ).toBe('Kaatsheuvel, North Brabant, Netherlands');
  });

  it('names a street address by its number and street', () => {
    const nameOf = (address: object) =>
      readFoundPlaces([nominatimPlace({ name: '', display_name: 'Low Lane, York', address })])[0]
        .name;
    expect(nameOf({ house_number: '12', road: 'High Street' })).toBe('12 High Street');
    expect(nameOf({})).toBe('Low Lane');
  });

  it('keeps two places of the same name in one town', () => {
    expect(readFoundPlaces([nominatimPlace(), nominatimPlace({ lat: '53.55' })]).length).toBe(2);
  });

  it('drops repeats and anything incomplete', () => {
    expect(readFoundPlaces([nominatimPlace(), nominatimPlace({ lat: '53.4979' })]).length).toBe(1);
    expect(
      readFoundPlaces([
        nominatimPlace({ lat: 'north' }),
        nominatimPlace({ lat: '95' }),
        nominatimPlace({ lon: undefined }),
        nominatimPlace({ display_name: '' }),
        null,
        'York',
      ]),
    ).toEqual([]);
    expect(readFoundPlaces({ error: 'no' })).toEqual([]);
  });
});
