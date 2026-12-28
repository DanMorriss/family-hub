import { Service, inject } from '@angular/core';
import { FoundPlace, readFoundPlaces } from '../../core/found-place';
import { ServerFunctions } from '../../shared/server-functions';

/** Looks up places, towns and postcodes through api/find-place.ts. */
@Service()
export class PlaceFinder {
  private readonly server = inject(ServerFunctions);
  /** Answers so far: the place search asks not to be sent the same thing twice. */
  private readonly found = new Map<string, FoundPlace[]>();

  async find(query: string): Promise<FoundPlace[]> {
    const key = query.trim().toLowerCase();
    const known = this.found.get(key);
    if (known) return known;
    const body = (await this.server.post('/api/find-place', { query })) as { places?: unknown };
    const places = readFoundPlaces(body.places);
    this.found.set(key, places);
    return places;
  }
}
