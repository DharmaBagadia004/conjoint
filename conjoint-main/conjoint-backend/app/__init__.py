import os
from dotenv import load_dotenv
from flask import Flask
from sqlalchemy import inspect, text
from sqlalchemy.exc import NoSuchTableError
from .config import Config
from .extensions import db, migrate
from flask_cors import CORS
# from .routes import bp


def _ensure_conjoint_price_config_column(app):
    with app.app_context():
        inspector = inspect(db.engine)
        try:
            columns = {column["name"] for column in inspector.get_columns("conjoint_survey")}
        except NoSuchTableError:
            return
        if "price_config" in columns:
            return

        with db.engine.begin() as connection:
            connection.execute(
                text("ALTER TABLE conjoint_survey ADD COLUMN price_config JSON")
            )
            connection.execute(
                text("UPDATE conjoint_survey SET price_config = '{}' WHERE price_config IS NULL")
            )


def _ensure_conjoint_design_config_column(app):
    with app.app_context():
        inspector = inspect(db.engine)
        try:
            columns = {column["name"] for column in inspector.get_columns("conjoint_survey")}
        except NoSuchTableError:
            return
        if "design_config" in columns:
            return

        with db.engine.begin() as connection:
            connection.execute(text("ALTER TABLE conjoint_survey ADD COLUMN design_config JSON"))
            connection.execute(
                text("UPDATE conjoint_survey SET design_config = '{}' WHERE design_config IS NULL")
            )


def _ensure_conjoint_archive_column(app):
    with app.app_context():
        inspector = inspect(db.engine)
        try:
            columns = {column["name"] for column in inspector.get_columns("conjoint_survey")}
        except NoSuchTableError:
            return
        if "is_archived" in columns:
            return

        with db.engine.begin() as connection:
            connection.execute(
                text("ALTER TABLE conjoint_survey ADD COLUMN is_archived BOOLEAN NOT NULL DEFAULT 0")
            )

def create_app(config_object=Config):
    # Load provider settings from conjoint-backend/.env regardless of the
    # directory from which Flask was launched. Do not override environment
    # variables supplied by the shell or hosting environment.
    backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    load_dotenv(os.path.join(backend_dir, ".env"), override=False)

    app = Flask(__name__, instance_relative_config=True)
    app.config.from_object(config_object)
    CORS(app)

    os.makedirs(app.instance_path, exist_ok=True)

    db.init_app(app)
    migrate.init_app(app, db)

    from . import models
    from .routes import bp
    app.register_blueprint(bp)
    _ensure_conjoint_price_config_column(app)
    _ensure_conjoint_design_config_column(app)
    _ensure_conjoint_archive_column(app)

    return app
