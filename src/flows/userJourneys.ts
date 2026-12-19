import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { BASE_URL, SEARCH_KEYWORDS } from '../config/env';
import {
  authLoginDuration,
  basketFlowDuration,
  basketOperationsTotal,
  businessFlowSuccessRate,
  catalogSearchDuration,
  checkoutFlowDuration,
  contractValidRate,
  ordersCompletedTotal,
} from '../metrics/customMetrics';

export interface SeededShopper {
  email: string;
  password: string;
  token: string;
  basketId: number;
  addressId: number;
  cardId: number;
}

export interface SetupData {
  productIds: number[];
  shoppers: SeededShopper[];
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

function safeJson<T>(res: http.RefinedResponse<http.ResponseType>): T | null {
  try {
    return res.json() as T;
  } catch {
    return null;
  }
}

function authHeaders(token: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

/**
 * Seeds an isolated pool of authenticated shoppers (with shipping address & card)
 * once during k6 setup() so load scenarios measure realistic steady-state commerce
 * rather than synthetic user-registration floods.
 */
export function seedWorkloadEnvironment(shopperCount = 12): SetupData {
  // Filter for high-inventory, uncapped SKUs so load tests measure server
  // performance rather than artificial stock-out / limitPerUser 400 errors.
  const qtyRes = http.get(`${BASE_URL}/api/Quantitys/`, {
    tags: { endpoint: 'setup_quantities' },
  });
  const qtyBody = qtyRes.json() as {
    data?: Array<{ ProductId: number; quantity: number; limitPerUser: number | null }>;
  };
  let productIds = (qtyBody?.data ?? [])
    .filter((q) => q.quantity >= 50 && q.limitPerUser === null)
    .map((q) => q.ProductId);

  if (productIds.length === 0) {
    const productsRes = http.get(`${BASE_URL}/rest/products/search?q=`, {
      tags: { endpoint: 'setup_catalog' },
    });
    const productsBody = productsRes.json() as { data?: Array<{ id: number }> };
    productIds = (productsBody?.data ?? [])
      .slice(0, 12)
      .map((p) => p.id)
      .filter((id) => typeof id === 'number');
  }

  if (productIds.length === 0) {
    throw new Error(`Failed to fetch eligible products during k6 setup: HTTP ${qtyRes.status}`);
  }

  const shoppers: SeededShopper[] = [];
  const runSalt = `${Date.now()}-${Math.floor(Math.random() * 100_000)}`;

  for (let i = 0; i < shopperCount; i++) {
    const email = `k6.shopper.${runSalt}.${i}@example.com`;
    const password = `K6LoadPass!${1000 + i}`;

    http.post(
      `${BASE_URL}/api/Users/`,
      JSON.stringify({
        email,
        password,
        passwordRepeat: password,
        securityQuestion: { id: 1, question: 'Your eldest siblings middle name?' },
        securityAnswer: 'PerfAnswer',
      }),
      { headers: JSON_HEADERS, tags: { endpoint: 'setup_register' } }
    );

    const loginRes = http.post(
      `${BASE_URL}/rest/user/login`,
      JSON.stringify({ email, password }),
      { headers: JSON_HEADERS, tags: { endpoint: 'setup_login' } }
    );
    const loginBody = loginRes.json() as {
      authentication?: { token: string; bid: number };
    };
    const token = loginBody?.authentication?.token;
    const basketId = loginBody?.authentication?.bid;

    if (!token || !basketId) {
      throw new Error(`Failed to seed shopper ${i}: HTTP ${loginRes.status}`);
    }

    const headers = authHeaders(token);
    const addrRes = http.post(
      `${BASE_URL}/api/Addresss/`,
      JSON.stringify({
        country: 'United States',
        fullName: `k6 Shopper ${i}`,
        mobileNum: 5551234000 + i,
        zipCode: '90210',
        streetAddress: `${100 + i} Load Test Ave`,
        city: 'Austin',
        state: 'TX',
      }),
      { headers, tags: { endpoint: 'setup_address' } }
    );
    const addressId = (addrRes.json() as { data?: { id: number } })?.data?.id ?? 1;

    const cardRes = http.post(
      `${BASE_URL}/api/Cards/`,
      JSON.stringify({
        fullName: `k6 Shopper ${i}`,
        cardNum: 4111111111111111,
        expMonth: 12,
        expYear: 2085,
      }),
      { headers, tags: { endpoint: 'setup_card' } }
    );
    const cardId = (cardRes.json() as { data?: { id: number } })?.data?.id ?? 1;

    shoppers.push({ email, password, token, basketId, addressId, cardId });
  }

  return { productIds, shoppers };
}

/**
 * Persona 1 (~60% traffic): Anonymous catalog browsing, search, and reviews lookup.
 */
export function runCatalogBrowserJourney(productIds: number[]): void {
  const keyword = SEARCH_KEYWORDS[Math.floor(Math.random() * SEARCH_KEYWORDS.length)];
  const productId = productIds[Math.floor(Math.random() * productIds.length)];

  group('01_Catalog_Browser', () => {
    const searchRes = http.get(
      `${BASE_URL}/rest/products/search?q=${encodeURIComponent(keyword)}`,
      { tags: { endpoint: 'catalog_search' } }
    );
    catalogSearchDuration.add(searchRes.timings.duration);

    let contractOk = false;
    try {
      const parsed = searchRes.json() as { status?: string; data?: unknown[] };
      contractOk = parsed.status === 'success' && Array.isArray(parsed.data);
    } catch {
      contractOk = false;
    }
    contractValidRate.add(contractOk);

    const searchPassed = check(searchRes, {
      'catalog search returns 200': (r) => r.status === 200,
      'catalog payload matches contract': () => contractOk,
    });

    const reviewsRes = http.get(`${BASE_URL}/rest/products/${productId}/reviews`, {
      tags: { endpoint: 'product_reviews' },
    });
    const reviewsPassed = check(reviewsRes, {
      'product reviews returns 200': (r) => r.status === 200,
    });

    businessFlowSuccessRate.add(searchPassed && reviewsPassed);
  });

  sleep(0.4 + Math.random() * 0.6);
}

/**
 * Persona 2 (~25% traffic): Returning user authenticates and performs basket CRUD.
 */
export function runAuthenticatedShopperJourney(
  shopper: SeededShopper,
  productIds: number[]
): void {
  const productId = productIds[Math.floor(Math.random() * productIds.length)];

  group('02_Authenticated_Shopper', () => {
    const flowStart = Date.now();

    const loginRes = http.post(
      `${BASE_URL}/rest/user/login`,
      JSON.stringify({ email: shopper.email, password: shopper.password }),
      { headers: JSON_HEADERS, tags: { endpoint: 'auth_login' } }
    );
    authLoginDuration.add(loginRes.timings.duration);

    const loginOk = check(loginRes, {
      'login returns 200': (r) => r.status === 200,
    });

    const token =
      safeJson<{ authentication?: { token?: string } }>(loginRes)?.authentication
        ?.token ?? shopper.token;
    const headers = authHeaders(token);

    const addRes = http.post(
      `${BASE_URL}/api/BasketItems/`,
      JSON.stringify({
        ProductId: productId,
        BasketId: String(shopper.basketId),
        quantity: 1,
      }),
      { headers, tags: { endpoint: 'basket_add' } }
    );
    basketOperationsTotal.add(1);

    const itemId = safeJson<{ data?: { id?: number } }>(addRes)?.data?.id;
    const addOk = check(addRes, {
      'add basket item returns 200': (r) => r.status === 200 && Boolean(itemId),
    });

    const getRes = http.get(`${BASE_URL}/rest/basket/${shopper.basketId}`, {
      headers,
      tags: { endpoint: 'basket_read' },
    });
    const getOk = check(getRes, {
      'read basket returns 200': (r) => r.status === 200,
    });

    let cleanupOk = true;
    if (itemId) {
      const delRes = http.del(`${BASE_URL}/api/BasketItems/${itemId}`, null, {
        headers,
        tags: { endpoint: 'basket_delete' },
      });
      basketOperationsTotal.add(1);
      cleanupOk = check(delRes, {
        'remove basket item returns 200': (r) => r.status === 200,
      });
    }

    basketFlowDuration.add(Date.now() - flowStart);
    contractValidRate.add(Boolean(itemId));
    businessFlowSuccessRate.add(loginOk && addOk && getOk && cleanupOk);
  });

  sleep(0.5 + Math.random() * 0.7);
}

/**
 * Persona 3 (~15% traffic): End-to-end transactional checkout buyer.
 */
export function runCheckoutBuyerJourney(
  shopper: SeededShopper,
  productIds: number[]
): void {
  const productId = productIds[Math.floor(Math.random() * productIds.length)];
  const headers = authHeaders(shopper.token);

  group('03_Checkout_Buyer', () => {
    const flowStart = Date.now();

    const addRes = http.post(
      `${BASE_URL}/api/BasketItems/`,
      JSON.stringify({
        ProductId: productId,
        BasketId: String(shopper.basketId),
        quantity: 1,
      }),
      { headers, tags: { endpoint: 'checkout_add_item' } }
    );
    const addOk = check(addRes, {
      'checkout seed item returns 200': (r) => r.status === 200,
    });

    const checkoutRes = http.post(
      `${BASE_URL}/rest/basket/${shopper.basketId}/checkout`,
      JSON.stringify({
        couponData: 'bnVsbA==',
        orderDetails: {
          paymentId: String(shopper.cardId),
          addressId: String(shopper.addressId),
          deliveryMethodId: '1',
        },
      }),
      { headers, tags: { endpoint: 'checkout_submit' } }
    );

    let confirmationId = '';
    try {
      confirmationId =
        (checkoutRes.json() as { orderConfirmation?: string })?.orderConfirmation ?? '';
    } catch {
      confirmationId = '';
    }

    const checkoutOk = check(checkoutRes, {
      'checkout returns 200': (r) => r.status === 200,
      'checkout returns orderConfirmation token': () => confirmationId.length > 5,
    });

    checkoutFlowDuration.add(Date.now() - flowStart);
    contractValidRate.add(confirmationId.length > 5);

    if (addOk && checkoutOk) {
      ordersCompletedTotal.add(1);
    }
    businessFlowSuccessRate.add(addOk && checkoutOk);
  });

  sleep(0.8 + Math.random() * 0.7);
}
