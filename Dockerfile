FROM php:8.2-apache

LABEL maintainer="EcoMining Architecture Team"
LABEL description="EcoMining IoT & Environmental Monitoring Platform (PHP 8.2 + PostgreSQL)"

# Instala dependencias do sistema e extensoes PostgreSQL (pdo_pgsql, pgsql)
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libpq-dev \
        curl \
    && docker-php-ext-install -j$(nproc) pdo pdo_pgsql pgsql \
    && a2enmod rewrite headers alias \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# Configuracoes de producao/desenvolvimento seguro para PHP 8.2
RUN { \
        echo "expose_php = Off"; \
        echo "date.timezone = America/Belem"; \
        echo "session.cookie_httponly = 1"; \
        echo "session.use_strict_mode = 1"; \
        echo "session.cookie_samesite = Lax"; \
        echo "upload_max_filesize = 10M"; \
        echo "post_max_size = 12M"; \
        echo "display_errors = Off"; \
        echo "log_errors = On"; \
    } > /usr/local/etc/php/conf.d/ecomining.ini

# Configura VirtualHost Apache:
# - /api/* roteado diretamente para o FrontController OO (fora do DocumentRoot)
# - /frontend/* e /* servindo a camada de apresentacao HTML5/CSS3/JS
RUN { \
        echo '<VirtualHost *:80>'; \
        echo '    ServerAdmin admin@ecomining.com.br'; \ 
        echo '    DocumentRoot /var/www/html/frontend'; \
        echo '    DirectoryIndex pages/login.html'; \
        echo ''; \
        echo '    # Roteamento da API REST para o FrontController OO'; \
        echo '    AliasMatch ^/api(/.*)?$ /var/www/html/backend/src/Config/FrontController.php'; \
        echo '    # Servico seguro de evidencias fotograficas (somente arquivos estaticos)'; \
        echo '    Alias /uploads/evidencias /var/www/html/backend/uploads/evidencias'; \
        echo '    # Alias opcional para links com prefixo /frontend/'; \
        echo '    Alias /frontend /var/www/html/frontend'; \
        echo ''; \
        echo '    <Directory /var/www/html/frontend>'; \
        echo '        Options -Indexes +FollowSymLinks'; \
        echo '        AllowOverride None'; \
        echo '        Require all granted'; \
        echo '        FileETag None'; \
        echo '        Header unset ETag'; \
        echo '        Header unset Last-Modified'; \
        echo '        Header set Cache-Control "no-store, no-cache, must-revalidate, max-age=0"'; \
        echo '        Header set Pragma "no-cache"'; \
        echo '        Header set Expires "0"'; \
        echo '        RewriteEngine On'; \
        echo '        RewriteRule ^$ /pages/login.html?v=4.0 [R=302,L]'; \
        echo '    </Directory>'; \
        echo ''; \
        echo '    <Directory /var/www/html/backend/src/Config>'; \
        echo '        Options -Indexes'; \
        echo '        AllowOverride None'; \
        echo '        Require all granted'; \
        echo '    </Directory>'; \
        echo ''; \
        echo '    <Directory /var/www/html/backend/uploads/evidencias>'; \
        echo '        Options -Indexes -ExecCGI'; \
        echo '        AllowOverride None'; \
        echo '        Require all granted'; \
        echo '        <FilesMatch "\.(php|phtml|phar|sh|cgi|pl)$">'; \
        echo '            Require all denied'; \
        echo '        </FilesMatch>'; \
        echo '    </Directory>'; \
        echo ''; \
        echo '    ErrorLog ${APACHE_LOG_DIR}/error.log'; \
        echo '    CustomLog ${APACHE_LOG_DIR}/access.log combined'; \
        echo '</VirtualHost>'; \
    } > /etc/apache2/sites-available/000-default.conf

WORKDIR /var/www/html

COPY backend/ /var/www/html/backend/
COPY frontend/ /var/www/html/frontend/

RUN mkdir -p /var/www/html/backend/uploads/evidencias \
    && chown -R www-data:www-data /var/www/html/backend/uploads

EXPOSE 80
