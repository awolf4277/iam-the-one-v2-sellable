import os


class Config:
    """Basic configuration for I AM THE ONE backend."""

    STRIPE_SECRET_KEY: str = os.getenv("STRIPE_SECRET_KEY", "")
    CORS_ORIGINS: str = os.getenv("CORS_ORIGINS", "*")
