import { ActivatedRouteSnapshot, BaseRouteReuseStrategy, DetachedRouteHandle } from '@angular/router';

/**
 * Oggi is kept alive while another page is shown: the 3D, the camera and the timeline come back as they were, and only
 * what changed in the meantime moves. Every other page is created anew.
 */
export class KeepHome extends BaseRouteReuseStrategy {
  private home: DetachedRouteHandle | null = null;
  private isHome(route: ActivatedRouteSnapshot): boolean {
    return route.routeConfig?.data?.['home'] === true;
  }
  override shouldDetach(route: ActivatedRouteSnapshot): boolean {
    return this.isHome(route);
  }
  override store(route: ActivatedRouteSnapshot, handle: DetachedRouteHandle | null): void {
    if (this.isHome(route)) this.home = handle;
  }
  override shouldAttach(route: ActivatedRouteSnapshot): boolean {
    return this.isHome(route) && !!this.home;
  }
  override retrieve(route: ActivatedRouteSnapshot): DetachedRouteHandle | null {
    return this.isHome(route) ? this.home : null;
  }
}
