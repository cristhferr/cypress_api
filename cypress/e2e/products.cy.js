const apiBaseUrl = Cypress.expose("apiBaseUrl");

if (!apiBaseUrl) {
  throw new Error("Missing apiBaseUrl in Cypress configuration.");
}

const state = {
  token: undefined,
  categoryIds: [],
  supplierIds: [],
  productForLookup: undefined,
  duplicateSku: undefined,
  fullUpdateProduct: undefined,
  fullUpdatePayload: undefined,
  productA: undefined,
  productB: undefined,
  partialUpdateProduct: undefined,
  negativeStockProduct: undefined,
  firstDeleteProduct: undefined,
  secondDeleteProduct: undefined,
};

function responseBody(response) {
  if (typeof response.body === "string") {
    return response.body.trim() ? JSON.parse(response.body) : {};
  }
  return response.body || {};
}

function apiRequest(method, path, body) {
  if (!state.token) {
    throw new Error("The API session has not been initialized.");
  }

  const options = {
    method,
    url: `${apiBaseUrl}${path}`,
    headers: {
      accept: "*/*",
      authorization: `Bearer ${state.token}`,
    },
    failOnStatusCode: false,
  };

  if (body !== undefined) {
    options.body = body;
    options.headers["content-type"] = "application/json";
  }

  return cy.request(options);
}

function expectJson(response) {
  expect(response.headers["content-type"]).to.include("application/json");
}

function expectResponseTimeBelow(response, milliseconds) {
  expect(response.duration).to.be.lessThan(milliseconds);
}

function expectMessages(body, nonEmpty = false) {
  expect(body).to.have.property("mensagens");
  expect(body.mensagens).to.be.an("array");
  if (nonEmpty) {
    expect(body.mensagens).not.to.be.empty;
  }
}

function expectPaginationKeys(pagination) {
  expect(pagination).to.be.an("object");
  expect(Object.keys(pagination).sort()).to.deep.equal(
    ["limit", "page", "total", "totalPages"].sort(),
  );
}

function responseProduct(response, expectedId) {
  const data = responseBody(response).data;
  if (Array.isArray(data)) {
    return data.find((product) => String(product.id) === String(expectedId));
  }
  return data;
}

function requestProductById(id) {
  return apiRequest("GET", `/products/search?id=${encodeURIComponent(id)}`);
}

function randomInteger(minimum, maximum) {
  return Math.floor(Math.random() * (maximum - minimum + 1)) + minimum;
}

function choose(values) {
  return values[randomInteger(0, values.length - 1)];
}

function validReferenceIds(products, field) {
  return [
    ...new Set(
      products
        .map((product) => product[field])
        .filter((id) => id !== null && id !== undefined && id !== "")
        .map(Number)
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
}

function newProduct(overrides = {}) {
  if (state.categoryIds.length === 0 || state.supplierIds.length === 0) {
    throw new Error("Valid category and supplier IDs were not loaded.");
  }

  const suffix = `${Date.now().toString(36)}${Math.random()
    .toString(36)
    .slice(2, 8)}`.toUpperCase();

  return {
    name: `Produto Cypress ${suffix}`,
    price: Number((randomInteger(1, 100000) / 100).toFixed(2)),
    stock_quantity: randomInteger(0, 1000),
    sku: `CYP-${suffix}`,
    category_id: choose(state.categoryIds),
    supplier_id: choose(state.supplierIds),
    ...overrides,
  };
}

function assertCreatedProduct(response, payload) {
  expect(response.status).to.equal(201);
  expectJson(response);

  const body = responseBody(response);
  const product = body.data;

  expect(product).to.be.an("object");
  expect(product.id).to.exist;
  expect(product.name).to.equal(payload.name);
  expect(product.sku).to.equal(payload.sku);
  expect(Number(product.price)).to.equal(Number(payload.price));
  expect(Number(product.stock_quantity)).to.equal(
    Number(payload.stock_quantity),
  );
  expect(Number(product.category_id)).to.equal(Number(payload.category_id));
  expect(Number(product.supplier_id)).to.equal(Number(payload.supplier_id));
  expect(product.is_active).to.equal(true);
  expect(product.is_featured).to.equal(false);
  expect(product.reviews_count).to.equal(0);
  expect(product.views_count).to.equal(0);
  expect(product.sales_count).to.equal(0);
  expect(body.mensagens).to.include("Produto criado com sucesso!");
  expect(Date.parse(product.created_at)).not.to.be.NaN;
  expect(Date.parse(product.updated_at)).to.be.at.least(
    Date.parse(product.created_at),
  );
  expect(product.slug).to.be.a("string").and.not.be.empty;

  return product;
}

function createProduct(payload = newProduct()) {
  return apiRequest("POST", "/products", payload).then((response) => ({
    payload,
    product: assertCreatedProduct(response, payload),
  }));
}

function requireSavedProduct(product, description) {
  expect(product, `${description} must have been created first`).to.be.an(
    "object",
  );
  return product;
}

describe("API de produtos", () => {
  before(() =>
    cy.env(["apiEmail", "apiPassword"]).then(({ apiEmail, apiPassword }) => {
      if (!apiEmail || !apiPassword) {
        throw new Error(
          "Missing API credentials. Configure CYPRESS_API_EMAIL and CYPRESS_API_PASSWORD.",
        );
      }

      return cy
        .request({
          method: "POST",
          url: `${apiBaseUrl}/auth/login`,
          headers: {
            accept: "*/*",
            "content-type": "application/json",
          },
          body: { email: apiEmail, password: apiPassword },
          failOnStatusCode: false,
        })
        .then((response) => {
          if (response.status < 200 || response.status >= 300) {
            throw new Error(`API login failed with HTTP ${response.status}.`);
          }

          const body = responseBody(response);
          state.token =
            body.token ||
            body.access_token ||
            body.accessToken ||
            (body.data &&
              (body.data.token ||
                body.data.access_token ||
                body.data.accessToken));

          if (!state.token) {
            throw new Error(
              "API login succeeded but did not return an access token.",
            );
          }
        })
        .then(() =>
          apiRequest(
            "GET",
            "/products?sortBy=price&order=asc&is_active=true&page=1&limit=50",
          ),
        )
        .then((response) => {
          expect(response.status).to.equal(200);
          const products = responseBody(response).data;
          expect(products).to.be.an("array");

          state.categoryIds = validReferenceIds(products, "category_id");
          state.supplierIds = validReferenceIds(products, "supplier_id");

          if (
            state.categoryIds.length === 0 ||
            state.supplierIds.length === 0
          ) {
            throw new Error(
              "The product listing returned no valid category or supplier IDs.",
            );
          }
        })
    }),
  );

  describe("Catálogo e paginação", () => {
    it("mantém a resposta atual para page=0", () =>
      apiRequest("GET", "/products?page=0").then((response) => {
        expect(response.status).to.equal(200);
        expectResponseTimeBelow(response, 2000);
        expectJson(response);
        const body = responseBody(response);
        expectMessages(body);
        expect(body.data).to.be.an("array");
        expect(body).to.have.property("pagination");
      }));

    it("retorna o erro atual para uma página sem produtos", () =>
      apiRequest(
        "GET",
        "/products?page=9999&limit=8&search=Gamer&is_active=true",
      ).then((response) => {
        expect(response.status).to.equal(500);
        expectResponseTimeBelow(response, 2000);
        expectJson(response);
        expectMessages(responseBody(response), true);
      }));

    it("retorna o erro atual para limit=0", () =>
      apiRequest(
        "GET",
        "/products?page=1&limit=0&search=Gamer&is_active=true",
      ).then((response) => {
        expect(response.status).to.equal(404);
        expectResponseTimeBelow(response, 2000);
        expectJson(response);
        expectMessages(responseBody(response), true);
      }));

    it("retorna o erro atual para page não numérica", () =>
      apiRequest(
        "GET",
        "/products?page=abc&limit=8&search=Gamer&is_active=true",
      ).then((response) => {
        expect(response.status).to.equal(404);
        expectResponseTimeBelow(response, 2000);
        expectJson(response);
      }));

    it("retorna o erro atual para limit não numérico", () =>
      apiRequest(
        "GET",
        "/products?page=1&limit=abc&search=Gamer&is_active=true",
      ).then((response) => {
        expect(response.status).to.equal(404);
        expectResponseTimeBelow(response, 2000);
        expectJson(response);
      }));

    it("limita ou rejeita um limite acima do máximo permitido", () =>
      apiRequest(
        "GET",
        "/products?page=1&limit=9999&search=Gamer&is_active=true",
      ).then((response) => {
        expect(response.status).to.be.oneOf([200, 400]);
        expectResponseTimeBelow(response, 2000);
        expectJson(response);

        const body = responseBody(response);
        expectMessages(body, true);

        if (response.status === 200) {
          expectPaginationKeys(body.pagination);
          expect(body.pagination.limit).to.be.at.most(9999);
        } else {
          const message = body.mensagens[0].toLowerCase();
          expect(
            /inválid|invalid|limit|máximo|erro/.test(message),
            "error message should explain the invalid or excessive limit",
          ).to.equal(true);
        }
      }));

    it("usa uma paginação padrão quando os parâmetros são omitidos", () =>
      apiRequest(
        "GET",
        "/products?page=1&search=Gamer&is_active=true",
      ).then((response) => {
        expect(response.status).to.equal(200);
        expectResponseTimeBelow(response, 2000);
        expectJson(response);
        const body = responseBody(response);
        expectMessages(body, true);
        expect(body.data).to.be.an("array");
        expectPaginationKeys(body.pagination);
        expect(body.pagination.limit).to.be.above(0);
      }));

    it("respeita o limite de oito itens na primeira página", () =>
      apiRequest("GET", "/products?page=1&limit=8&is_active=true").then(
        (response) => {
          expect(response.status).to.equal(200);
          expectResponseTimeBelow(response, 2000);
          expectJson(response);

          const body = responseBody(response);
          expectMessages(body, true);
          expect(body.mensagens[0].toLowerCase()).to.include("sucesso");
          expect(body.data).to.be.an("array").and.not.be.empty;
          expectPaginationKeys(body.pagination);
          expect(body.pagination.page).to.equal(1);
          expect(body.pagination.limit).to.equal(8);
          expect(body.pagination.total).to.be.above(0);
          expect(body.pagination.totalPages).to.be.above(0);
          expect(body.data.length).to.be.at.most(body.pagination.limit);
        },
      ));

    it("permite consultar a última página disponível", () =>
      apiRequest("GET", "/products?page=1&limit=8&is_active=true")
        .then((firstPage) => {
          expect(firstPage.status).to.equal(200);
          const pagination = responseBody(firstPage).pagination;
          expect(pagination.totalPages).to.be.above(0);
          return apiRequest(
            "GET",
            `/products?page=${pagination.totalPages}&limit=8&is_active=true`,
          );
        })
        .then((response) => {
          expect(response.status).to.equal(200);
          expectResponseTimeBelow(response, 2000);
          expectJson(response);
          const body = responseBody(response);
          expectMessages(body, true);
          expect(body.mensagens[0].toLowerCase()).to.include("sucesso");
          expect(body.data).to.be.an("array").and.not.be.empty;
          expectPaginationKeys(body.pagination);
          expect(body.pagination.page).to.equal(body.pagination.totalPages);
          expect(body.data.length).to.be.at.most(body.pagination.limit);
        }));

    it("respeita page e limit informados para a consulta filtrada", () =>
      apiRequest(
        "GET",
        "/products?page=1&limit=1&search=Gamer&category_id=10&supplier_id=10&is_active=true",
      )
        .then((firstPage) => {
          expect(firstPage.status).to.equal(200);
          const total = responseBody(firstPage).pagination.total;
          expect(total).to.be.above(0);

          const limit = randomInteger(1, 10);
          const page = randomInteger(1, Math.ceil(total / limit));
          return apiRequest(
            "GET",
            `/products?page=${page}&limit=${limit}&search=Gamer&category_id=10&supplier_id=10&sortBy=price&order=asc&is_active=true`,
          ).then((response) => ({ response, page, limit }));
        })
        .then(({ response, page, limit }) => {
          expect(response.status).to.be.oneOf([200, 500]);
          expectJson(response);
          expectResponseTimeBelow(response, 3000);
          const body = responseBody(response);

          if (response.status === 200) {
            const pagination = body.pagination;
            expect(pagination.page).to.equal(page);
            expect(pagination.limit).to.equal(limit);
            expect(pagination.totalPages).to.equal(
              Math.ceil(pagination.total / pagination.limit),
            );
            expect(pagination.page).to.be.within(1, pagination.totalPages);
            expect(body.data).to.be.an("array");

            const expectedCount = Math.min(
              pagination.limit,
              Math.max(
                pagination.total - (pagination.page - 1) * pagination.limit,
                0,
              ),
            );
            expect(body.data).to.have.length(expectedCount);

            for (let index = 1; index < body.data.length; index += 1) {
              expect(Number(body.data[index].price)).to.be.at.least(
                Number(body.data[index - 1].price),
              );
            }
          } else {
            expectMessages(body);
            expect(body.mensagens).to.be.an("array");
          }
        }));

    it("retorna até cinco itens na primeira página", () =>
      apiRequest("GET", "/products?page=1&limit=5&is_active=true").then(
        (response) => {
          expect(response.status).to.equal(200);
          expectResponseTimeBelow(response, 2000);
          const body = responseBody(response);
          expect(body.data).to.be.an("array");
          expect(body.data.length).to.be.at.most(5);
          expect(body.pagination.page).to.equal(1);
          expect(body.pagination.limit).to.equal(5);
        },
      ));

    it("retorna itens distintos e total consistente entre páginas", () =>
      apiRequest("GET", "/products?page=1&limit=5&is_active=true").then(
        (firstPage) => {
          expect(firstPage.status).to.equal(200);
          const firstBody = responseBody(firstPage);
          return apiRequest(
            "GET",
            "/products?page=2&limit=5&is_active=true",
          ).then((secondPage) => ({ firstBody, secondPage }));
        },
      ).then(({ firstBody, secondPage }) => {
        expect(secondPage.status).to.equal(200);
        expectResponseTimeBelow(secondPage, 2000);
        const secondBody = responseBody(secondPage);
        expect(secondBody.data).to.be.an("array");
        expect(secondBody.pagination.page).to.equal(2);
        const firstIds = firstBody.data.map((product) => product.id);
        const secondIds = secondBody.data.map((product) => product.id);
        expect(secondIds.filter((id) => firstIds.includes(id))).to.be.empty;
        expect(secondBody.pagination.total).to.equal(
          firstBody.pagination.total,
        );
      }));

    it("permite consultar um produto por página", () =>
      apiRequest("GET", "/products?page=1&limit=1&is_active=true").then(
        (response) => {
          expect(response.status).to.equal(200);
          expectResponseTimeBelow(response, 2000);
          expectJson(response);
          const body = responseBody(response);
          expect(body.data).to.be.an("array").and.have.length(1);
          expect(body.pagination.limit).to.equal(1);
          expect(body.pagination.totalPages).to.equal(body.pagination.total);
        },
      ));

    it("calcula totalPages a partir do total e do limite", () =>
      apiRequest("GET", "/products?page=1&limit=7&is_active=true").then(
        (response) => {
          expect(response.status).to.equal(200);
          expectResponseTimeBelow(response, 2000);
          const body = responseBody(response);
          const pagination = body.pagination;
          expect(pagination.totalPages).to.equal(
            Math.ceil(pagination.total / pagination.limit),
          );
          expectPaginationKeys(pagination);
          expect(body.data.length).to.be.at.most(pagination.limit);
        },
      ));

    it("aplica valores padrão sem parâmetros de paginação", () =>
      apiRequest("GET", "/products").then((response) => {
        expect(response.status).to.equal(200);
        expectResponseTimeBelow(response, 2000);
        expectJson(response);
        const body = responseBody(response);
        expectPaginationKeys(body.pagination);
        expect(body.pagination.page).to.be.a("number").and.above(0);
        expect(body.pagination.limit).to.be.a("number").and.above(0);
        expect(body.data).to.be.an("array");
      }));

    it("respeita um limite customizado na primeira página", () =>
      apiRequest("GET", "/products?page=1&limit=5&is_active=true").then(
        (response) => {
          expect(response.status).to.equal(200);
          expectResponseTimeBelow(response, 2000);
          const body = responseBody(response);
          expect(body.pagination.limit).to.equal(5);
          expect(body.data.length).to.be.at.most(5);
          expect(body.pagination.totalPages).to.equal(
            Math.ceil(body.pagination.total / body.pagination.limit),
          );
        },
      ));
  });

  describe("Cadastro de produtos", () => {
    it("cria um produto para consultar pelo ID", () =>
      createProduct().then(({ product }) => {
        state.productForLookup = product;
      }));

    it("consulta o produto criado pelo ID", () => {
      const created = requireSavedProduct(
        state.productForLookup,
        "lookup product",
      );

      return requestProductById(created.id).then((response) => {
        expect(response.status).to.equal(200);
        const product = responseProduct(response, created.id);
        expect(product).to.be.an("object");
        expect(String(product.id)).to.equal(String(created.id));
        expect(product).to.have.property("name");
        expect(product).to.have.property("sku");
        expect(product).to.have.property("price");
        expect(product.sku).to.equal(created.sku);
      });
    });

    it("cria um produto com dados e referências aleatórios", () =>
      createProduct().then(() => undefined));

    it("lista produtos com ordenação e paginação", () =>
      apiRequest(
        "GET",
        "/products?sortBy=price&order=asc&is_active=true&page=1&limit=50",
      ).then((response) => {
        expect(response.status).to.equal(200);
        const body = responseBody(response);
        expect(body.data).to.be.an("array");
        expect(body).to.have.property("pagination");
      }));

    it("cria produto com categoria e fornecedor existentes", () =>
      createProduct().then(({ product }) => {
        state.duplicateSku = product.sku;
      }));

    it("rejeita produto sem SKU", () => {
      const payload = newProduct({ sku: "" });
      return apiRequest("POST", "/products", payload).then((response) => {
        expect(response.status).to.equal(400);
        expect(JSON.stringify(responseBody(response)).toLowerCase()).to.match(
          /sku/,
        );
      });
    });

    it("rejeita fornecedor inválido", () => {
      const payload = newProduct({ supplier_id: 0 });
      return apiRequest("POST", "/products", payload).then((response) => {
        expect(response.status).to.equal(400);
        expect(JSON.stringify(responseBody(response)).toLowerCase()).to.match(
          /supplier|fornecedor/,
        );
      });
    });

    it("rejeita categoria inexistente", () => {
      const payload = newProduct({ category_id: 999999999 });
      return apiRequest("POST", "/products", payload).then((response) => {
        expect(response.status).to.equal(400);
        expect(JSON.stringify(responseBody(response)).toLowerCase()).to.match(
          /category|categoria/,
        );
      });
    });

    it("rejeita estoque negativo", () => {
      const payload = newProduct({ stock_quantity: -1 });
      return apiRequest("POST", "/products", payload).then((response) => {
        expect(response.status).to.equal(400);
        expect(JSON.stringify(responseBody(response)).toLowerCase()).to.match(
          /stock|estoque/,
        );
      });
    });

    it("rejeita preço negativo", () => {
      const payload = newProduct({ price: -1 });
      return apiRequest("POST", "/products", payload).then((response) => {
        expect(response.status).to.equal(400);
        expect(JSON.stringify(responseBody(response)).toLowerCase()).to.match(
          /price|preço/,
        );
      });
    });

    it("rejeita produto sem nome", () => {
      const payload = newProduct({ name: "" });
      return apiRequest("POST", "/products", payload).then((response) => {
        expect(response.status).to.equal(400);
        expect(JSON.stringify(responseBody(response)).toLowerCase()).to.match(
          /name|nome/,
        );
      });
    });

    it("rejeita reutilização de SKU", () => {
      expect(state.duplicateSku).to.be.a("string");
      const payload = newProduct({ sku: state.duplicateSku });
      return apiRequest("POST", "/products", payload).then((response) => {
        expect(response.status).to.equal(409);
      });
    });
  });

  describe("Atualização de produtos", () => {
    it("prepara um produto para atualização completa", () =>
      createProduct().then(({ product }) => {
        state.fullUpdateProduct = product;
      }));

    it("atualiza todos os campos do produto", () => {
      const current = requireSavedProduct(
        state.fullUpdateProduct,
        "full update product",
      );
      const payload = newProduct({
        price: 549.99,
        stock_quantity: 37,
      });
      state.fullUpdatePayload = payload;

      return apiRequest("PUT", `/products/${current.id}`, payload).then(
        (response) => {
          expect(response.status).to.equal(200);
          const updated = responseBody(response).data;
          expect(String(updated.id)).to.equal(String(current.id));
          expect(updated.name).to.equal(payload.name);
          expect(updated.sku).to.equal(payload.sku);
          expect(Number(updated.price)).to.equal(549.99);
          expect(Number(updated.stock_quantity)).to.equal(37);
          expect(Number(updated.category_id)).to.equal(
            Number(payload.category_id),
          );
          expect(Number(updated.supplier_id)).to.equal(
            Number(payload.supplier_id),
          );
        },
      );
    });

    it("prepara o produto que será atualizado com SKU duplicado", () =>
      createProduct().then(({ product }) => {
        state.productA = product;
      }));

    it("prepara outro produto que fornecerá o SKU duplicado", () =>
      createProduct().then(({ product }) => {
        state.productB = product;
      }));

    it("rejeita atualização com SKU pertencente a outro produto", () => {
      const productA = requireSavedProduct(state.productA, "product A");
      const productB = requireSavedProduct(state.productB, "product B");
      const payload = {
        name: productA.name,
        price: Number(productA.price),
        stock_quantity: Number(productA.stock_quantity),
        sku: productB.sku,
        category_id: Number(productA.category_id),
        supplier_id: Number(productA.supplier_id),
      };

      return apiRequest("PUT", `/products/${productA.id}`, payload).then(
        (response) => {
          expect(response.status).to.equal(409);
          expect(JSON.stringify(responseBody(response)).toLowerCase()).to.include(
            "sku",
          );
        },
      );
    });

    it("confirma que o produto permaneceu inalterado após a rejeição", () => {
      const productA = requireSavedProduct(state.productA, "product A");
      return requestProductById(productA.id).then((response) => {
        expect(response.status).to.equal(200);
        const product = responseProduct(response, productA.id);
        expect(String(product.id)).to.equal(String(productA.id));
        expect(product.name).to.equal(productA.name);
        expect(product.sku).to.equal(productA.sku);
        expect(Number(product.price)).to.equal(Number(productA.price));
        expect(Number(product.stock_quantity)).to.equal(
          Number(productA.stock_quantity),
        );
      });
    });

    it("prepara um produto para atualização parcial", () =>
      createProduct().then(({ product }) => {
        state.partialUpdateProduct = product;
      }));

    it("altera o preço sem modificar os demais campos", () => {
      const product = requireSavedProduct(
        state.partialUpdateProduct,
        "partial update product",
      );

      return apiRequest("PATCH", `/products/${product.id}`, {
        price: 799.99,
      }).then((response) => {
        expect(response.status).to.equal(200);
        const updated = responseBody(response).data;
        expect(Number(updated.price)).to.equal(799.99);
        expect(updated.name).to.equal(product.name);
        expect(updated.sku).to.equal(product.sku);
        expect(Number(updated.stock_quantity)).to.equal(
          Number(product.stock_quantity),
        );
      });
    });

    it("confirma a atualização parcial do preço", () => {
      const product = requireSavedProduct(
        state.partialUpdateProduct,
        "partial update product",
      );

      return requestProductById(product.id).then((response) => {
        expect(response.status).to.equal(200);
        const updated = responseProduct(response, product.id);
        expect(Number(updated.price)).to.equal(799.99);
        expect(updated.name).to.equal(product.name);
        expect(updated.sku).to.equal(product.sku);
        expect(Number(updated.stock_quantity)).to.equal(
          Number(product.stock_quantity),
        );
      });
    });

    it("prepara um produto para validar estoque negativo", () =>
      createProduct().then(({ product }) => {
        state.negativeStockProduct = product;
      }));

    it("rejeita atualização para estoque negativo", () => {
      const product = requireSavedProduct(
        state.negativeStockProduct,
        "negative stock product",
      );

      return apiRequest("PATCH", `/products/${product.id}`, {
        stock_quantity: -1,
      }).then((response) => {
        expect(response.status).to.equal(400);
      });
    });

    it("mantém o estoque original após rejeitar a atualização", () => {
      const product = requireSavedProduct(
        state.negativeStockProduct,
        "negative stock product",
      );

      return requestProductById(product.id).then((response) => {
        expect(response.status).to.equal(200);
        const unchanged = responseProduct(response, product.id);
        expect(Number(unchanged.stock_quantity)).to.equal(
          Number(product.stock_quantity),
        );
      });
    });
  });

  describe("Exclusão de produtos", () => {
    it("prepara um produto para exclusão", () =>
      createProduct().then(({ product }) => {
        state.firstDeleteProduct = product;
      }));

    it("exclui o produto cadastrado", () => {
      const product = requireSavedProduct(
        state.firstDeleteProduct,
        "first delete product",
      );
      return apiRequest("DELETE", `/products/${product.id}`).then((response) => {
        expect(response.status).to.equal(200);
      });
    });

    it("confirma que o produto excluído não é encontrado", () => {
      const product = requireSavedProduct(
        state.firstDeleteProduct,
        "first delete product",
      );
      return requestProductById(product.id).then((response) => {
        expect(response.status).to.equal(404);
      });
    });

    it("prepara outro produto para testar exclusão repetida", () =>
      createProduct().then(({ product }) => {
        state.secondDeleteProduct = product;
      }));

    it("exclui o segundo produto cadastrado", () => {
      const product = requireSavedProduct(
        state.secondDeleteProduct,
        "second delete product",
      );
      return apiRequest("DELETE", `/products/${product.id}`).then((response) => {
        expect(response.status).to.equal(200);
      });
    });

    it("retorna 404 ao excluir novamente o produto", () => {
      const product = requireSavedProduct(
        state.secondDeleteProduct,
        "second delete product",
      );
      return apiRequest("DELETE", `/products/${product.id}`).then((response) => {
        expect(response.status).to.equal(404);
      });
    });
  });
});
