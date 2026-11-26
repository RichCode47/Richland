"use strict";

const { HttpError } = require("../errors/http-error");

function notFoundHandler(_request, _response, next) {
  next(new HttpError(404, "NOT_FOUND", "The requested resource was not found."));
}

function createErrorHandler(logger = console) {
  return (error, request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }

    let status = error instanceof HttpError ? error.status : 500;
    let code = error instanceof HttpError ? error.code : "INTERNAL_SERVER_ERROR";
    let message = error instanceof HttpError
      ? error.message
      : "An unexpected server error occurred.";

    if (error?.type === "entity.parse.failed") {
      status = 400;
      code = "INVALID_JSON";
      message = "The request body must contain valid JSON.";
    } else if (error?.type === "entity.too.large") {
      status = 413;
      code = "REQUEST_TOO_LARGE";
      message = "The request body exceeds the allowed size.";
    } else if (error?.code === "P2002") {
      status = 409;
      code = "CONFLICT";
      message = "The request conflicts with an existing record.";
    } else if (error?.code === "P2003") {
      status = 409; code = "RELATED_RECORD_CONFLICT"; message = "A required related record is missing or still in use.";
    } else if (error?.code === "P2025") {
      status = 404;
      code = "NOT_FOUND";
      message = "The requested resource was not found.";
    }

    if (["EACCES", "ECONNREFUSED", "ETIMEDOUT", "P1001", "P1002", "P1017", "P2021", "P2022"].includes(error?.code)) { status = 503; code = "DATABASE_UNAVAILABLE"; message = "The database is unavailable or its migrations are pending."; }

    if (status >= 500) {
      logger.error?.("KPOU API request failed.", {
        requestId: request.id,
        errorName: error?.cause?.name || error?.name || "Error",
        errorCode: error?.cause?.code || error?.code || null,
      });
    }

    response.status(status).json({
      message,
      error: {
        code,
        message,
        requestId: request.id,
      },
    });
  };
}

module.exports = { createErrorHandler, notFoundHandler };
