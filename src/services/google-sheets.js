const { google } = require('googleapis');

class GoogleSheetsClient {
  constructor() {
    this.auth = null;
    this.sheets = null;
    this.sheetName = null;
    this.sheetId = null;
  }

  async authenticate(serviceAccountKey) {
    try {
      const auth = new google.auth.GoogleAuth({
        credentials: JSON.parse(serviceAccountKey),
        scopes: ['https://www.googleapis.com/auth/spreadsheets']
      });
      
      this.auth = await auth.getClient();
      this.sheets = google.sheets({ version: 'v4', auth: this.auth });
      
      console.log('✅ Успешная аутентификация в Google Sheets API');
      return true;
    } catch (error) {
      console.error('❌ Ошибка аутентификации Google Sheets:', error.message);
      throw error;
    }
  }

  /**
   * Находит самый свежий (активный) лист в таблице
   * Парсит дату из названия листа и выбирает самый новый
   */
  async findActiveSheet(spreadsheetId) {
    try {
      console.log(`ℹ️ Получаю метаданные таблицы: ${spreadsheetId}`);
      
      const res = await this.sheets.spreadsheets.get({
        spreadsheetId,
        fields: 'sheets(properties(sheetId,title,hidden))'
      });

      if (!res.data.sheets || res.data.sheets.length === 0) {
        throw new Error('В таблице не найдено ни одного листа');
      }

      console.log(`ℹ️ Найдено листов в таблице: ${res.data.sheets.length}`);

      // Список служебных листов, которые нужно игнорировать
      const serviceSheets = [
        'Maintenance',
        'Special Instructions',
        'Migration',
        'Keywords',
        'Monthly Meeting'
      ];

      // Regex для поиска дат формата "Nov 08, 2026" или "July 16, 2026"
      // Ищет: 3-4 буквы (месяц) + пробел + 2 цифры (день) + запятая + пробел + 4 цифры (год)
      const datePattern = /^([A-Za-z]{3,4})\s(\d{2}),\s(\d{4})$/;

      // Месяцы для парсинга
      const monthMap = {
        'jan': 0, 'january': 0,
        'feb': 1, 'february': 1,
        'mar': 2, 'march': 2,
        'apr': 3, 'april': 3,
        'may': 4,
        'jun': 5, 'june': 5,
        'jul': 6, 'july': 6,
        'aug': 7, 'august': 7,
        'sep': 8, 'september': 8,
        'oct': 9, 'october': 9,
        'nov': 10, 'november': 10,
        'dec': 11, 'december': 11
      };

      // Фильтруем листы:
      // 1. Видимые (не скрытые)
      // 2. НЕ служебные
      // 3. Содержат дату в формате "MMM DD, YYYY"
      const workingSheetsWithDates = res.data.sheets
        .filter(sheet => {
          const isHidden = sheet.properties.hidden;
          const isService = serviceSheets.includes(sheet.properties.title);
          const hasDate = datePattern.test(sheet.properties.title);
          
          return !isHidden && !isService && hasDate;
        })
        .map(sheet => {
          const match = sheet.properties.title.match(datePattern);
          if (match) {
            const monthStr = match[1].toLowerCase();
            const day = parseInt(match[2], 10);
            const year = parseInt(match[3], 10);
            const month = monthMap[monthStr];
            
            if (month !== undefined) {
              const timestamp = new Date(year, month, day).getTime();
              return {
                sheet,
                timestamp,
                title: sheet.properties.title
              };
            }
          }
          return null;
        })
        .filter(item => item !== null);

      console.log(`ℹ️ Рабочих листов с датой найдено: ${workingSheetsWithDates.length}`);

      if (workingSheetsWithDates.length === 0) {
        throw new Error(
          'Не найдено листов с датой в названии.\n' +
          'Служебные листы исключены: Maintenance, Special Instructions, Migration, Keywords, Monthly Meeting.\n' +
          'Ожидаемый формат названия листа: "Nov 08, 2026", "July 16, 2026" и т.д.'
        );
      }

      // Сортируем по дате и берём самый свежий (максимальная дата)
      workingSheetsWithDates.sort((a, b) => b.timestamp - a.timestamp);
      const selectedSheetData = workingSheetsWithDates[0];
      
      this.sheetName = selectedSheetData.sheet.properties.title;
      this.sheetId = selectedSheetData.sheet.properties.sheetId;

      console.log(`✅ [Google Sheets] Выбран самый свежий лист: "${this.sheetName}" (Дата: ${new Date(selectedSheetData.timestamp).toLocaleDateString('ru-RU')})`);
      return this.sheetName;
    } catch (error) {
      console.error('❌ Ошибка поиска листа:', error.message);
      console.error('   Проверьте:');
      console.error('   1. Формат названия листа: "Nov 08, 2026" или "July 16, 2026"');
      console.error('   2. Что лист не скрыт и не в списке служебных');
      console.error('   3. Что Service Account имеет доступ к таблице');
      throw error;
    }
  }

  /**
   * Нормализует URL для сравнения
   */
  _normalizeUrl(url) {
    if (!url) return '';
    return url
      .toLowerCase()
      .replace(/^https?:\/\//, '') // Удаляем http:// или https://
      .replace(/\/$/, '') // Удаляем завершающий слэш
      .trim();
  }

  /**
   * Получает список всех URL сайтов из строки 3 активного листа
   * Возвращает массив объектов { url, columnNumber, columnLetter }
   */
  async getSitesFromSheet(spreadsheetId) {
    try {
      // Находим активный лист если еще не найден
      if (!this.sheetName) {
        await this.findActiveSheet(spreadsheetId);
      }

      console.log(`ℹ️ Читаю список сайтов из листа "${this.sheetName}"...`);

      // Читаем 3-ю строку (где хранятся URL сайтов)
      const range = `'${this.sheetName}'!A3:AZ3`;
      
      const res = await this.sheets.spreadsheets.values.get({
        spreadsheetId,
        range
      });

      if (!res.data.values || res.data.values.length === 0) {
        throw new Error(`Третья строка листа "${this.sheetName}" пуста. Добавьте URL сайтов в строку 3.`);
      }

      const headerRow = res.data.values[0];
      const sites = [];

      for (let i = 0; i < headerRow.length; i++) {
        const cellValue = headerRow[i];
        if (cellValue && cellValue.trim()) {
          // Проверяем что это похоже на URL (содержит точку)
          const trimmedValue = cellValue.trim();
          if (trimmedValue.includes('.')) {
            // Добавляем https:// если нет протокола
            let url = trimmedValue;
            if (!url.startsWith('http://') && !url.startsWith('https://')) {
              url = 'https://' + url;
            }
            
            sites.push({
              url: url.replace(/\/$/, ''), // Убираем trailing slash
              columnNumber: i + 1,
              columnLetter: this._numberToLetter(i + 1)
            });
          }
        }
      }

      if (sites.length === 0) {
        throw new Error(`В строке 3 листа "${this.sheetName}" не найдено ни одного URL сайта.`);
      }

      console.log(`✅ Найдено ${sites.length} сайтов в таблице:`);
      sites.forEach(site => {
        console.log(`   Колонка ${site.columnLetter}: ${site.url}`);
      });

      return sites;
    } catch (error) {
      console.error('❌ Ошибка получения списка сайтов:', error.message);
      throw error;
    }
  }

  /**
   * Находит колонку по URL сайта
   */
  async findColumnByUrl(spreadsheetId, url) {
    try {
      // Находим активный лист если еще не найден
      if (!this.sheetName) {
        await this.findActiveSheet(spreadsheetId);
      }

      const normalizedSearchUrl = this._normalizeUrl(url);
      console.log(`ℹ️ Ищу URL: "${normalizedSearchUrl}" в листе "${this.sheetName}"`);

      // Читаем 3-ю строку (где хранятся URL сайтов) - расширяем до AA для поддержки 26+ сайтов
      const range = `'${this.sheetName}'!A3:AA3`;
      console.log(`ℹ️ Читаю диапазон: ${range}`);
      
      const res = await this.sheets.spreadsheets.values.get({
        spreadsheetId,
        range
      });

      if (!res.data.values || res.data.values.length === 0) {
        throw new Error(`Третья строка листа "${this.sheetName}" пуста или не содержит данных`);
      }

      const headerRow = res.data.values[0];
      console.log(`ℹ️ Найдено ${headerRow.length} колонок в 3-й строке`);
      
      // Ищем колонку с совпадающим URL
      let foundColumnIndex = -1;
      for (let i = 0; i < headerRow.length; i++) {
        const cellUrl = this._normalizeUrl(headerRow[i]);
        console.log(`   Колонка ${this._numberToLetter(i + 1)}: "${headerRow[i]}" → нормализовано: "${cellUrl}"`);
        if (cellUrl === normalizedSearchUrl) {
          foundColumnIndex = i;
          break;
        }
      }

      if (foundColumnIndex === -1) {
        const availableUrls = headerRow
          .map((cell, idx) => `Колонка ${this._numberToLetter(idx + 1)}: ${cell || '(пусто)'}`)
          .join('\n  ');
        
        throw new Error(
          `URL "${url}" не найден в 3-й строке листа "${this.sheetName}".\n` +
          `Доступные URL:\n  ${availableUrls}`
        );
      }

      const columnNumber = foundColumnIndex + 1;
      const columnLetter = this._numberToLetter(columnNumber);
      
      console.log(`✅ [Google Sheets] URL найден в колонке ${columnLetter} (индекс ${columnNumber})`);
      return columnNumber;
    } catch (error) {
      console.error(`❌ Ошибка поиска колонки для ${url}:`, error.message);
      throw error;
    }
  }

  /**
   * Очищает колонку начиная со строки 5 по строку 31
   */
  async clearColumn(spreadsheetId, columnNumber) {
    try {
      const columnLetter = this._numberToLetter(columnNumber);
      const range = `'${this.sheetName}'!${columnLetter}5:${columnLetter}31`;
      
      await this.sheets.spreadsheets.values.clear({
        spreadsheetId,
        range
      });

      console.log(`✅ [Google Sheets] Колонка ${columnLetter} очищена (строки 5-31)`);
    } catch (error) {
      console.error('❌ Ошибка очистки колонки:', error.message);
      throw error;
    }
  }

  /**
   * Записывает результаты обновлений в таблицу (со строки 5 по 31)
   */
  async writeResults(spreadsheetId, columnNumber, updates) {
    try {
      const columnLetter = this._numberToLetter(columnNumber);
      
      if (!updates || updates.length === 0) {
        console.log(`ℹ️ [Google Sheets] Нет обновлений для записи в колонку ${columnLetter}`);
        return;
      }

      // Формируем значения для записи
      const values = updates.map(plugin => [
        `${plugin.name}: ${plugin.current_version} to ${plugin.new_version}`
      ]);

      // Вычисляем диапазон для записи (начиная со строки 5)
      const startRow = 5;
      const endRow = Math.min(startRow + updates.length - 1, 31); // Максимум до строки 31
      
      if (updates.length > 27) {
        console.warn(`⚠️ Внимание: обновлений (${updates.length}) больше чем строк для записи (5-31). Записано будет только 27.`);
      }

      const range = `'${this.sheetName}'!${columnLetter}${startRow}:${columnLetter}${endRow}`;

      await this.sheets.spreadsheets.values.update({
        spreadsheetId,
        range,
        valueInputOption: 'RAW',
        requestBody: {
          values: values.slice(0, 27) // Ограничиваем 27 строками (5-31)
        }
      });

      console.log(
        `✅ [Google Sheets] Записано ${Math.min(updates.length, 27)} обновлений в колонку ${columnLetter}` +
        ` листа "${this.sheetName}" (строки ${startRow}-${endRow})`
      );
    } catch (error) {
      console.error('❌ Ошибка записи результатов:', error.message);
      throw error;
    }
  }

  /**
   * Записывает сообщение об ошибке (на строку 5)
   */
  async writeErrorMessage(spreadsheetId, columnNumber, errorMessage) {
    try {
      const columnLetter = this._numberToLetter(columnNumber);
      const range = `'${this.sheetName}'!${columnLetter}5`;
      
      await this.sheets.spreadsheets.values.update({
        spreadsheetId,
        range,
        valueInputOption: 'RAW',
        requestBody: {
          values: [[`❌ Ошибка: ${errorMessage}`]]
        }
      });

      console.log(
        `⚠️ [Google Sheets] Записана ошибка в колонку ${columnLetter} ` +
        `листа "${this.sheetName}": ${errorMessage}`
      );
    } catch (error) {
      console.error('❌ Ошибка записи сообщения об ошибке:', error.message);
      throw error;
    }
  }

  /**
   * Преобразует номер колонки в буквенное обозначение (1 -> A, 27 -> AA)
   */
  _numberToLetter(num) {
    let letter = '';
    while (num > 0) {
      num--;
      letter = String.fromCharCode(65 + (num % 26)) + letter;
      num = Math.floor(num / 26);
    }
    return letter;
  }
}

module.exports = new GoogleSheetsClient();
