"""Inventory HTTP API. Database failures never expose driver details."""
from collections import defaultdict
from typing import Annotated

import pymysql
from fastapi import Depends, FastAPI, Query
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator
from starlette.exceptions import HTTPException

from app.database import ProductRepository

app = FastAPI(title="ShadeCraft Inventory")

MAX_INPUT_LINES = 100
MAX_PRODUCT_QUANTITY = 999


class InventoryCheckItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_id: Annotated[StrictInt, Field(gt=0)]
    quantity: Annotated[StrictInt, Field(gt=0)]


class InventoryCheckRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: Annotated[list[InventoryCheckItem], Field(min_length=1, max_length=MAX_INPUT_LINES)]

    @model_validator(mode="after")
    def validate_aggregated_quantities(self):
        totals = defaultdict(int)
        for item in self.items:
            totals[item.product_id] += item.quantity
        if any(qty > MAX_PRODUCT_QUANTITY for qty in totals.values()):
            raise ValueError(f"Aggregated quantity per product cannot exceed {MAX_PRODUCT_QUANTITY}.")
        return self

    def aggregated_items(self) -> dict[int, int]:
        totals: dict[int, int] = defaultdict(int)
        for item in self.items:
            totals[item.product_id] += item.quantity
        return dict(sorted(totals.items()))


def repository():
    return ProductRepository()


@app.exception_handler(RequestValidationError)
async def validation_error(request, exc):
    fields = [{"field": ".".join(map(str, error["loc"])), "message": error["msg"]}
              for error in exc.errors()]
    return JSONResponse(status_code=422, content={"code": "VALIDATION_ERROR",
        "message": "Please check the request fields.", "details": {"fields": fields}})


@app.exception_handler(pymysql.MySQLError)
async def database_error(request, exc):
    return JSONResponse(status_code=503, content={"code": "DEPENDENCY_UNAVAILABLE",
        "message": "Inventory is temporarily unavailable."})


@app.exception_handler(HTTPException)
async def http_error(request, exc):
    return JSONResponse(status_code=exc.status_code,
        content={"code": "NOT_FOUND" if exc.status_code == 404 else "HTTP_ERROR",
                 "message": "Route not found." if exc.status_code == 404 else "Request not allowed."})


@app.exception_handler(Exception)
async def internal_error(request, exc):
    return JSONResponse(status_code=500, content={"code": "INTERNAL_ERROR",
        "message": "An unexpected error occurred."})


@app.get("/health")
def health(repo=Depends(repository)):
    try:
        repo.health()
    except (pymysql.MySQLError, KeyError, ValueError):
        return JSONResponse(status_code=503, content={"code": "DEPENDENCY_UNAVAILABLE",
            "message": "Inventory is temporarily unavailable."})
    return {"status": "ok"}


@app.get("/api/products")
def list_products(name: Annotated[str | None, Query(max_length=200)] = None,
                  repo=Depends(repository)):
    return repo.list_products(name.strip() if name else None)


@app.get("/api/products/{product_id}")
def get_product(product_id: int, repo=Depends(repository)):
    product = repo.get_product(product_id)
    if product is None:
        return JSONResponse(status_code=404, content={"code": "PRODUCT_NOT_FOUND",
            "message": "A requested product was not found.",
            "details": {"product_ids": [product_id]}})
    return product


@app.post("/api/inventory/check")
def check_inventory(payload: InventoryCheckRequest, repo=Depends(repository)):
    requested = payload.aggregated_items()
    stock = repo.get_stock_by_ids(list(requested.keys()))
    missing = sorted(pid for pid in requested if pid not in stock)
    if missing:
        return JSONResponse(
            status_code=404,
            content={
                "code": "PRODUCT_NOT_FOUND",
                "message": "One or more requested products were not found.",
                "details": {"product_ids": missing},
            },
        )
    shortages = [
        {"product_id": pid, "requested": requested[pid], "available": stock[pid]}
        for pid in requested
        if requested[pid] > stock[pid]
    ]
    return {"available": not shortages, "shortages": shortages}
