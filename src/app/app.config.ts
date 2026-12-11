import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { ApplicationConfig } from '@angular/core';
import { PreloadAllModules, provideRouter, withPreloading } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { httpTimeoutInterceptor } from './core/common/http-timeout.interceptor';

import { APP_ROUTES } from './app.routes';
import { initializeApp, provideFirebaseApp } from '@angular/fire/app';
import { getAuth, provideAuth } from '@angular/fire/auth';
import { getFirestore, provideFirestore } from '@angular/fire/firestore';
import { getFunctions, provideFunctions } from '@angular/fire/functions';
import { getPerformance, providePerformance } from '@angular/fire/performance';
import { getStorage, provideStorage } from '@angular/fire/storage';

import { environment } from '../environments/environment';

import { registerLicense } from '@syncfusion/ej2-base';
import { SYNC_FUSION_LICENSE_KEY } from '../secrets/syncfusion-license';

registerLicense(SYNC_FUSION_LICENSE_KEY);

export const appConfig: ApplicationConfig = {
    providers: [
        provideRouter(APP_ROUTES, withPreloading(PreloadAllModules)),
        provideAnimationsAsync(),
        provideHttpClient(withInterceptors([httpTimeoutInterceptor])),

        // IMPORTANT: Initialize Firebase app BEFORE other AngularFire providers
        provideFirebaseApp(() => initializeApp(environment.firebase)),

        provideAuth(() => {
            // Persistence defaults to indexedDB-local — no explicit
            // setPersistence: calling it on a restored/ signing-in Auth
            // can wipe the stored firebase:authUser session on reload.
            return getAuth();
        }),
        provideFirestore(() => getFirestore()),
        provideFunctions(() => getFunctions(undefined as any, 'us-central1')),
        providePerformance(() => getPerformance()),
        provideStorage(() => getStorage()),
    ],
};
